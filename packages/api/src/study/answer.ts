import { gradeTyped } from "@rooted-ru/content";
import type { TypedResult } from "@rooted-ru/content";
import type { Database } from "@rooted-ru/db";
import { word, wordForm } from "@rooted-ru/db/schema/content";
import {
  learnerProfile,
  reviewLog,
  studyQueue,
  studySession,
  studySessionCard,
  userWordState,
} from "@rooted-ru/db/schema/study";
import {
  deriveStage,
  isLate,
  lateReview,
  levelSignalFor,
  reviewWord,
  shouldRepeat,
  updateLevelEstimate,
} from "@rooted-ru/study-engine";
import type {
  Answer,
  EngineConfig,
  LevelEstimate,
  Rating,
  RepeatInSession,
  ReviewResult,
  Stage,
  WordState,
} from "@rooted-ru/study-engine";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import {
  badRequest,
  conflict,
  isStaleWrite,
  isUniqueViolation,
  notFound,
} from "./errors";
import { buildOptions } from "./plan";
import { findSession, settleExpiry } from "./session";
import {
  configFor,
  defaultProfile,
  levelOf,
  loadProfile,
  loadWordState,
  stateColumns,
  storeWordState,
  toWordState,
} from "./state";
import type { StateRow } from "./state";
import { cardView, glossesFor, loadCards, sessionView } from "./view";
import type { CardRow, CardView, SessionRow, SessionView } from "./view";

/** What the learner did, as the client sends it. Checks are graded here. */
export type CardAnswer =
  | { prompt: "intro"; choice: "learn" | "know" }
  | { prompt: "check"; choice: number }
  | { prompt: "recall"; remembered: boolean }
  | { prompt: "type"; typed: string }
  | { prompt: "listen"; choice: number };

export interface AnswerInput {
  sessionId: string;
  seq: number;
  /** 0, or 1 when answering again after an undo. */
  attempt: number;
  answer: CardAnswer;
  durationMs?: number;
  /**
   * When the learner answered, for an answer sent late (from the device's
   * outbox after a reload, or an offline round). Defaults to now.
   */
  answeredAt?: Date;
}

/** How long after the fact a queued answer is still taken at its own time. */
export const MAX_ANSWER_LAG_MS = 8 * 86_400_000;

/**
 * The time an answer counts at: the device's time when it's believable,
 * never in the future, never before the round started or its last answer.
 */
export function answerTime(
  requested: Date | undefined,
  now: Date,
  floor: Date,
  maxLagMs = MAX_ANSWER_LAG_MS
): Date {
  if (!requested || requested.getTime() < now.getTime() - maxLagMs) {
    return now;
  }
  const at = Math.min(requested.getTime(), now.getTime());
  return new Date(Math.max(at, floor.getTime()));
}

export interface AnswerResult {
  seq: number;
  attempt: number;
  rating: Rating | null;
  /** Check cards: whether the pick was right, and which option was. */
  correct: boolean | null;
  correctOption: number | null;
  /** Type cards: how the typed answer compared to the word. */
  typed: TypedResult | null;
  /** The word's stage after the answer, for "Back to Learning" and the like. */
  stage: Stage;
  /** Its stage before, so the round's end can show which way it moved. */
  previousStage: Stage;
  due: Date | null;
  /** The in-session repeat this answer added, if any. */
  addedCard: CardView | null;
  completed: boolean;
  /** True when this was a retry of an answer already saved. */
  replayed: boolean;
}

const writeKey = (
  sessionId: string,
  seq: number,
  attempt: number,
  kind: "answer" | "undo"
) => `${sessionId}:${seq}:${attempt}:${kind}`;

/** 1 when the learner's state row for the word carries this write key. */
const appliedBy = (userId: string, wordId: number, key: string) =>
  sql<number>`(select 1 from ${userWordState} where ${userWordState.userId} = ${userId} and ${userWordState.wordId} = ${wordId} and ${userWordState.writeKey} = ${key})`;

/** 1 when the learner has no state row for the word. */
const appliedByDelete = (userId: string, wordId: number) =>
  sql<number>`(select 1 where not exists (select 1 from ${userWordState} where ${userWordState.userId} = ${userId} and ${userWordState.wordId} = ${wordId}))`;

const correctIndex = (card: CardRow) =>
  card.options ? card.options.indexOf(card.wordId) : -1;

const pickedRight = (card: CardRow, choice: number) => {
  const options = card.options ?? [];
  if (choice < 0 || choice >= options.length) {
    throw badRequest("no such option");
  }
  return options[choice] === card.wordId;
};

/** Grades a typed answer against the card's word and its forms. */
async function gradeTypedAnswer(
  db: Database,
  card: CardRow,
  typed: string
): Promise<TypedResult> {
  const [[target], forms] = await db.batch([
    db
      .select({ lemma: word.lemma })
      .from(word)
      .where(eq(word.id, card.wordId))
      .limit(1),
    db
      .select({ form: wordForm.form })
      .from(wordForm)
      .where(eq(wordForm.wordId, card.wordId)),
  ]);
  if (!target) {
    throw notFound();
  }
  return gradeTyped(
    typed,
    target.lemma,
    forms.map((row) => row.form)
  );
}

function toEngineAnswer(
  card: CardRow,
  answer: CardAnswer,
  typed: TypedResult | null
): Answer {
  if (answer.prompt !== card.prompt) {
    throw badRequest(`card ${card.seq} is a ${card.prompt} card`);
  }
  switch (answer.prompt) {
    case "intro": {
      // An intro back after a missed "I know this" check is for learning:
      // the claim was tested once this round, so it isn't tested again.
      const choice = card.source === "repeat" ? "learn" : answer.choice;
      return { choice, prompt: "intro" };
    }
    case "check": {
      return {
        claimedKnown: card.claimedKnown,
        correct: pickedRight(card, answer.choice),
        prompt: "check",
      };
    }
    case "recall": {
      return { prompt: "recall", remembered: answer.remembered };
    }
    case "type": {
      return { prompt: "type", result: typed ?? "wrong" };
    }
    case "listen": {
      return { correct: pickedRight(card, answer.choice), prompt: "listen" };
    }
    default: {
      const unknown: never = answer;
      throw badRequest(`unknown answer ${JSON.stringify(unknown)}`);
    }
  }
}

/** How a typed answer compares to the card's word, for a Type card. */
function typedResult(
  card: CardRow,
  answer: CardAnswer,
  target: { lemma: string } | undefined,
  forms: string[]
): TypedResult | null {
  if (answer.prompt !== "type" || card.prompt !== "type") {
    return null;
  }
  if (!target) {
    throw notFound();
  }
  return gradeTyped(answer.typed, target.lemma, forms);
}

/** Where a repeat shown after `afterCards` more cards sorts. */
function repeatSortKey(
  current: CardRow,
  upcoming: CardRow[],
  afterCards: number
): number {
  const before = afterCards === 0 ? current : upcoming[afterCards - 1];
  const after = upcoming[afterCards];
  if (!before) {
    const last = upcoming.at(-1) ?? current;
    return last.sortKey + 1;
  }
  return after ? (before.sortKey + after.sortKey) / 2 : before.sortKey + 1;
}

async function replayAnswer(
  db: Database,
  session: SessionRow,
  card: CardRow,
  attempt: number
): Promise<AnswerResult | null> {
  const [logged] = await db
    .select()
    .from(reviewLog)
    .where(
      and(
        eq(reviewLog.sessionId, session.id),
        eq(reviewLog.seq, card.seq),
        eq(reviewLog.attempt, attempt),
        eq(reviewLog.kind, "answer")
      )
    )
    .limit(1);
  if (!logged) {
    return null;
  }
  const [[added], [current]] = await db.batch([
    db
      .select()
      .from(studySessionCard)
      .where(
        and(
          eq(studySessionCard.sessionId, session.id),
          eq(studySessionCard.addedBy, card.seq)
        )
      )
      .limit(1),
    db.select().from(studySession).where(eq(studySession.id, session.id)),
  ]);
  const profile =
    (await loadProfile(db, session.userId)) ?? defaultProfile(session.userId);
  const state = logged.state ? loadWordState(logged.state) : null;
  const answer = logged.answer as CardAnswer | null;
  const isCheck = answer?.prompt === "check" || answer?.prompt === "listen";
  const glosses = added ? await glossesFor(db, added.options ?? []) : new Map();
  const typed =
    answer?.prompt === "type"
      ? await gradeTypedAnswer(db, card, answer.typed)
      : null;
  return {
    addedCard: added ? cardView(added, glosses) : null,
    attempt,
    completed: current?.status === "completed",
    correct: isCheck ? card.options?.[answer.choice] === card.wordId : null,
    correctOption: isCheck ? correctIndex(card) : null,
    due: state?.due ?? null,
    // A replay only has the state after; "unchanged" is the safe reading.
    previousStage: deriveStage(state, configFor(profile)),
    rating: logged.rating,
    replayed: true,
    seq: card.seq,
    stage: deriveStage(state, configFor(profile)),
    typed,
  };
}

const sessionQuery = (db: Database, sessionId: string) =>
  db.select().from(studySession).where(eq(studySession.id, sessionId)).limit(1);

/** The round, when it's this learner's. */
function ownRound(row: SessionRow | undefined, userId: string): SessionRow {
  if (!row || row.userId !== userId) {
    throw notFound();
  }
  return row;
}

async function loadAnswerContext(
  db: Database,
  userId: string,
  sessionId: string,
  seq: number,
  now: Date
) {
  const [[row], cards] = await db.batch([
    sessionQuery(db, sessionId),
    loadCards(db, sessionId),
  ]);
  const session = await settleExpiry(db, ownRound(row, userId), now);
  const card = cards.find((c) => c.seq === seq);
  if (!card) {
    throw notFound();
  }
  return { card, cards, session };
}

/**
 * Everything an answer reads, in one round trip: the round and its cards,
 * this card's log, the profile, and the card's word with the learner's
 * state for it.
 */
async function readAnswer(
  db: Database,
  userId: string,
  input: AnswerInput,
  now: Date
) {
  const cardWord = db
    .select({ wordId: studySessionCard.wordId })
    .from(studySessionCard)
    .where(
      and(
        eq(studySessionCard.sessionId, input.sessionId),
        eq(studySessionCard.seq, input.seq)
      )
    );
  const [[row], cards, logs, [profile], [stateRow], [target], forms] =
    await db.batch([
      sessionQuery(db, input.sessionId),
      loadCards(db, input.sessionId),
      db
        .select({ attempt: reviewLog.attempt, kind: reviewLog.kind })
        .from(reviewLog)
        .where(
          and(
            eq(reviewLog.sessionId, input.sessionId),
            eq(reviewLog.seq, input.seq)
          )
        ),
      db
        .select()
        .from(learnerProfile)
        .where(eq(learnerProfile.userId, userId))
        .limit(1),
      db
        .select()
        .from(userWordState)
        .where(
          and(
            eq(userWordState.userId, userId),
            inArray(userWordState.wordId, cardWord)
          )
        )
        .limit(1),
      db
        .select({ frequencyRank: word.frequencyRank, lemma: word.lemma })
        .from(word)
        .where(inArray(word.id, cardWord))
        .limit(1),
      db
        .select({ form: wordForm.form })
        .from(wordForm)
        .where(inArray(wordForm.wordId, cardWord)),
    ]);
  const session = await settleExpiry(db, ownRound(row, userId), now);
  const card = cards.find((c) => c.seq === input.seq);
  if (!card) {
    throw notFound();
  }
  return {
    card,
    cards,
    forms: forms.map((f) => f.form),
    logs,
    profile: profile ?? defaultProfile(userId),
    session,
    stateRow,
    target,
  };
}

type NewCard = typeof studySessionCard.$inferInsert;

/** Refuses answers the session can't take; returns the cards still to come. */
function assertAnswerable(
  session: SessionRow,
  card: CardRow,
  cards: CardRow[],
  attempt: number,
  now: Date,
  /** Whether this card's first answer was undone. */
  undone: boolean
): CardRow[] {
  // A late answer counts at its own time, so one given before midnight
  // still lands in a round that has since expired.
  if (session.status === "expired" && session.expiresAt <= now) {
    throw conflict("session-expired");
  }
  if (session.status === "completed") {
    throw conflict("session-closed");
  }
  if (card.answeredAt) {
    throw conflict("already-answered");
  }
  const expected = undone ? 1 : 0;
  if (attempt !== expected) {
    throw badRequest(`expected attempt ${expected}`);
  }
  const pending = cards.filter((c) => c.answeredAt === null);
  if (pending[0]?.seq !== card.seq) {
    throw conflict("not-next");
  }
  return pending.slice(1);
}

/** The in-session repeat to add after this answer, if the budget allows. */
async function planRepeat(
  db: Database,
  session: SessionRow,
  card: CardRow,
  cards: CardRow[],
  upcoming: CardRow[],
  repeat: RepeatInSession | null
): Promise<NewCard | null> {
  if (
    !(repeat && shouldRepeat(repeat, session.repeatsUsed, session.repeatBudget))
  ) {
    return null;
  }
  const seq = Math.max(...cards.map((c) => c.seq)) + 1;
  const key = `${session.id}:${seq}`;
  const options =
    repeat.prompt === "check"
      ? await buildOptions(db, [{ key, wordId: card.wordId }])
      : null;
  return {
    addedBy: card.seq,
    claimedKnown: repeat.claimedKnown ?? false,
    options: options?.get(key) ?? null,
    planned: repeat.planned,
    prompt: repeat.prompt,
    seq,
    sessionId: session.id,
    sortKey: repeatSortKey(card, upcoming, repeat.afterCards),
    source: "repeat",
    wordId: card.wordId,
  };
}

/** How a caller other than the live round wants an answer applied. */
export interface AnswerOptions {
  /**
   * The round's cards, repeats included, came with it (a synced offline
   * round): no repeat is planned here.
   */
  givenRepeats?: boolean;
  /** How old an answer's own time may be; MAX_ANSWER_LAG_MS by default. */
  maxLagMs?: number;
}

interface AnswerPlan {
  userId: string;
  session: SessionRow;
  card: CardRow;
  input: AnswerInput;
  now: Date;
  stateRow: StateRow | undefined;
  before: WordState | null;
  result: ReviewResult;
  /** Older than the word's last review: logged, schedule unchanged. */
  late: boolean;
  levelBefore: LevelEstimate | null;
  levelAfter: LevelEstimate | null;
  added: NewCard | null;
  completed: boolean;
}

/** The user_word_state write for a rated answer, and its applied check. */
function stateWrite(db: Database, plan: AnswerPlan) {
  const { card, result, stateRow, userId } = plan;
  if (!(result.rating && result.state) || plan.late) {
    return { applied: sql<number>`1`, writes: [] };
  }
  const key = writeKey(plan.session.id, card.seq, plan.input.attempt, "answer");
  const columns = {
    ...stateColumns(result.state),
    engineVersion: result.engineVersion,
    writeKey: key,
  };
  const write = stateRow
    ? db
        .update(userWordState)
        .set({ ...columns, rowVersion: stateRow.rowVersion + 1 })
        .where(
          and(
            eq(userWordState.userId, userId),
            eq(userWordState.wordId, card.wordId),
            eq(userWordState.rowVersion, stateRow.rowVersion)
          )
        )
    : db
        .insert(userWordState)
        .values({ ...columns, userId, wordId: card.wordId });
  // A rated word is no longer waiting in the learner's queue.
  const unqueue = db
    .delete(studyQueue)
    .where(
      and(eq(studyQueue.userId, userId), eq(studyQueue.wordId, card.wordId))
    );
  return {
    applied: appliedBy(userId, card.wordId, key),
    writes: [write, unqueue],
  };
}

function answerWrites(db: Database, plan: AnswerPlan): BatchItem<"sqlite">[] {
  const { added, card, input, levelAfter, now, result, session, userId } = plan;
  const state = stateWrite(db, plan);
  const writes: BatchItem<"sqlite">[] = [
    ...state.writes,
    db.insert(reviewLog).values({
      answer: input.answer,
      attempt: input.attempt,
      before: plan.before ? storeWordState(plan.before) : null,
      durationMs: input.durationMs ?? null,
      elapsedDays: result.elapsedDays,
      engineVersion: result.engineVersion,
      kind: "answer",
      levelBefore: levelAfter ? { estimate: plan.levelBefore } : null,
      prompt: card.prompt,
      rating: result.rating,
      reviewedAt: now,
      seq: card.seq,
      sessionId: session.id,
      state: result.state ? storeWordState(result.state) : null,
      stateApplied: state.applied,
      userId,
      wordId: card.wordId,
    }),
    db
      .update(studySessionCard)
      .set({ answeredAt: now })
      .where(
        and(
          eq(studySessionCard.sessionId, session.id),
          eq(studySessionCard.seq, card.seq),
          isNull(studySessionCard.answeredAt)
        )
      ),
  ];
  if (added) {
    writes.push(db.insert(studySessionCard).values(added));
  }
  // Counted in SQL, so two answers landing together both count.
  const repeatsUsed = sql`${studySession.repeatsUsed} + ${added && !added.planned ? 1 : 0}`;
  writes.push(
    db
      .update(studySession)
      .set(
        plan.completed
          ? { completedAt: now, repeatsUsed, status: "completed" }
          : { repeatsUsed }
      )
      .where(eq(studySession.id, session.id))
  );
  if (levelAfter) {
    writes.push(
      db
        .update(learnerProfile)
        .set({ levelSignals: levelAfter.signals, levelTheta: levelAfter.theta })
        .where(
          and(
            eq(learnerProfile.userId, userId),
            // Only over the estimate this answer started from: if another
            // answer moved it meanwhile, this one signal is dropped, not
            // the other's.
            eq(learnerProfile.levelSignals, plan.levelBefore?.signals ?? 0)
          )
        )
    );
  }
  return writes;
}

/** Runs writes as one D1 batch, which D1 applies as a transaction. */
async function runBatch(db: Database, writes: BatchItem<"sqlite">[]) {
  const [first, ...rest] = writes;
  if (first) {
    await db.batch([first, ...rest]);
  }
}

const newCardRow = (added: NewCard): CardRow => ({
  ...added,
  addedBy: added.addedBy ?? null,
  answeredAt: null,
  claimedKnown: added.claimedKnown ?? false,
  options: added.options ?? null,
  planned: added.planned ?? false,
});

/** When the round last moved: its start or its latest answer. */
function latestIn(session: SessionRow, cards: CardRow[]): Date {
  let latest = session.createdAt;
  for (const card of cards) {
    if (card.answeredAt && card.answeredAt > latest) {
      latest = card.answeredAt;
    }
  }
  return latest;
}

/**
 * The engine's review of an answer. One older than the word's last review
 * (another device moved on first) is rated but leaves the schedule alone.
 */
function review(
  before: WordState | null,
  answer: Answer,
  now: Date,
  config: EngineConfig
): { late: boolean; result: ReviewResult } {
  if (before && isLate(before, now)) {
    return { late: true, result: lateReview(before, answer, config) };
  }
  return { late: false, result: reviewWord(before, answer, now, config) };
}

/** What the client hears back about an answer just saved. */
async function answered(
  db: Database,
  plan: AnswerPlan,
  engineAnswer: Answer,
  typed: TypedResult | null,
  config: EngineConfig
): Promise<AnswerResult> {
  const { added, before, card, input, result } = plan;
  const glosses = await glossesFor(db, added?.options ?? []);
  const correct =
    engineAnswer.prompt === "check" || engineAnswer.prompt === "listen"
      ? engineAnswer.correct
      : null;
  return {
    addedCard: added ? cardView(newCardRow(added), glosses) : null,
    attempt: input.attempt,
    completed: plan.completed,
    correct,
    correctOption: correct === null ? null : correctIndex(card),
    due: result.state?.due ?? null,
    previousStage: deriveStage(before, config),
    rating: result.rating,
    replayed: false,
    seq: card.seq,
    stage: deriveStage(result.state, config),
    typed,
  };
}

/**
 * Applies one answer. Every write happens in one D1 batch (a transaction):
 * the review_log row, the user_word_state write guarded on the row version it
 * read, the card, any in-session repeat, the session and the level estimate.
 * A retried submit hits review_log's unique key and returns the saved result.
 */
export async function answerCard(
  db: Database,
  userId: string,
  input: AnswerInput,
  serverNow: Date,
  options: AnswerOptions = {}
): Promise<AnswerResult> {
  const { givenRepeats = false, maxLagMs = MAX_ANSWER_LAG_MS } = options;
  const requested = answerTime(
    input.answeredAt,
    serverNow,
    new Date(0),
    maxLagMs
  );
  const read = await readAnswer(db, userId, input, requested);
  const { card, cards, profile, session, stateRow, target } = read;
  const now = answerTime(
    requested,
    serverNow,
    latestIn(session, cards),
    maxLagMs
  );
  // A retried submit: the saved result, not a second answer.
  if (
    read.logs.some((l) => l.kind === "answer" && l.attempt === input.attempt)
  ) {
    const replay = await replayAnswer(db, session, card, input.attempt);
    if (replay) {
      return replay;
    }
  }
  const upcoming = assertAnswerable(
    session,
    card,
    cards,
    input.attempt,
    now,
    read.logs.some((l) => l.kind === "undo")
  );

  const typed = typedResult(card, input.answer, target, read.forms);
  const engineAnswer = toEngineAnswer(card, input.answer, typed);
  const config = configFor(profile);
  const before = stateRow ? toWordState(stateRow) : null;
  const { late, result } = review(before, engineAnswer, now, config);
  // Level estimate: only first meetings with a word carry a signal.
  const signal = levelSignalFor(
    before,
    engineAnswer,
    target?.frequencyRank ?? 1
  );
  const levelBefore = levelOf(profile, config);
  const added = givenRepeats
    ? null
    : await planRepeat(
        db,
        session,
        card,
        cards,
        upcoming,
        result.repeatInSession
      );
  const plan: AnswerPlan = {
    added,
    before,
    card,
    completed: upcoming.length === 0 && added === null,
    input,
    late,
    levelAfter: signal
      ? updateLevelEstimate(levelBefore, signal, config)
      : null,
    levelBefore,
    now,
    result,
    session,
    stateRow,
    userId,
  };

  try {
    await runBatch(db, answerWrites(db, plan));
  } catch (error) {
    const saved = isUniqueViolation(error, "review_log")
      ? await replayAnswer(db, session, card, input.attempt)
      : null;
    if (saved) {
      return saved;
    }
    if (isStaleWrite(error)) {
      throw conflict("state-changed");
    }
    throw error;
  }

  return await answered(db, plan, engineAnswer, typed, config);
}

export interface UndoInput {
  sessionId: string;
  seq: number;
}

type LogRow = typeof reviewLog.$inferSelect;

/**
 * The answer an undo applies to: attempt 0 of the session's latest answer.
 * Null when it was already undone (a retried undo).
 */
async function findUndoable(
  db: Database,
  session: SessionRow,
  card: CardRow
): Promise<LogRow | null> {
  const logs = await db
    .select()
    .from(reviewLog)
    .where(
      and(eq(reviewLog.sessionId, session.id), eq(reviewLog.seq, card.seq))
    )
    .orderBy(asc(reviewLog.id));
  const answer = logs.find((l) => l.kind === "answer" && l.attempt === 0);
  if (!answer) {
    throw notFound();
  }
  if (logs.some((l) => l.kind === "undo")) {
    if (logs.some((l) => l.kind === "answer" && l.attempt === 1)) {
      throw conflict("already-corrected");
    }
    return null;
  }
  if (session.status === "expired") {
    throw conflict("session-expired");
  }
  const [later] = await db
    .select({ id: reviewLog.id })
    .from(reviewLog)
    .where(
      and(
        eq(reviewLog.sessionId, session.id),
        eq(reviewLog.kind, "answer"),
        gt(reviewLog.id, answer.id)
      )
    )
    .limit(1);
  if (later) {
    throw conflict("too-late");
  }
  return answer;
}

/** Restores the word's state and logs the undo, guarded like an answer. */
function undoStateWrites(
  db: Database,
  userId: string,
  card: CardRow,
  answer: LogRow,
  now: Date,
  engineVersion: string
): BatchItem<"sqlite">[] {
  const answerKey = writeKey(card.sessionId, card.seq, 0, "answer");
  const undoKey = writeKey(card.sessionId, card.seq, 0, "undo");
  const writes: BatchItem<"sqlite">[] = [];
  let stateApplied = sql<number>`1`;
  if (answer.rating) {
    const written = and(
      eq(userWordState.userId, userId),
      eq(userWordState.wordId, card.wordId),
      eq(userWordState.writeKey, answerKey)
    );
    if (answer.before) {
      writes.push(
        db
          .update(userWordState)
          .set({
            ...stateColumns(loadWordState(answer.before)),
            rowVersion: sql`${userWordState.rowVersion} + 1`,
            writeKey: undoKey,
          })
          .where(written)
      );
      stateApplied = appliedBy(userId, card.wordId, undoKey);
    } else {
      // The answer created the state, so undoing it leaves the word new.
      writes.push(db.delete(userWordState).where(written));
      stateApplied = appliedByDelete(userId, card.wordId);
    }
  }
  writes.push(
    db.insert(reviewLog).values({
      answer: null,
      attempt: 0,
      before: answer.state,
      engineVersion,
      kind: "undo",
      levelBefore: null,
      prompt: card.prompt,
      rating: null,
      reviewedAt: now,
      seq: card.seq,
      sessionId: card.sessionId,
      state: answer.before,
      stateApplied,
      userId,
      wordId: card.wordId,
    })
  );
  return writes;
}

/** Reopens the card, drops the repeat it added and restores the level. */
function undoSessionWrites(
  db: Database,
  session: SessionRow,
  card: CardRow,
  added: CardRow | undefined,
  answer: LogRow,
  userId: string
): BatchItem<"sqlite">[] {
  const writes: BatchItem<"sqlite">[] = [
    db
      .update(studySessionCard)
      .set({ answeredAt: null })
      .where(
        and(
          eq(studySessionCard.sessionId, session.id),
          eq(studySessionCard.seq, card.seq)
        )
      ),
  ];
  if (added) {
    writes.push(
      db
        .delete(studySessionCard)
        .where(
          and(
            eq(studySessionCard.sessionId, session.id),
            eq(studySessionCard.seq, added.seq),
            isNull(studySessionCard.answeredAt)
          )
        )
    );
  }
  writes.push(
    db
      .update(studySession)
      .set({
        completedAt: null,
        repeatsUsed: sql`max(0, ${studySession.repeatsUsed} - ${added && !added.planned ? 1 : 0})`,
        status: "active",
      })
      .where(eq(studySession.id, session.id))
  );
  const level = answer.levelBefore;
  if (level) {
    writes.push(
      db
        .update(learnerProfile)
        .set({
          levelSignals: level.estimate?.signals ?? 0,
          levelTheta: level.estimate?.theta ?? null,
        })
        .where(eq(learnerProfile.userId, userId))
    );
  }
  return writes;
}

/**
 * Undoes the session's latest answer, once (product spec §4.4). The word's
 * state goes back to the `before` stored in review_log (or is deleted if the
 * answer created it), the repeat it added is removed, and the card can be
 * answered again as attempt 1. An undo is logged, never erased, so the log
 * stays append-only. A retried undo returns the session unchanged.
 */
export async function undoAnswer(
  db: Database,
  userId: string,
  input: UndoInput,
  now: Date
): Promise<SessionView> {
  const { card, session } = await loadAnswerContext(
    db,
    userId,
    input.sessionId,
    input.seq,
    now
  );
  const answer = await findUndoable(db, session, card);
  if (!answer) {
    // Already undone: a retry.
    return sessionView(db, session);
  }
  const [added] = await db
    .select()
    .from(studySessionCard)
    .where(
      and(
        eq(studySessionCard.sessionId, session.id),
        eq(studySessionCard.addedBy, card.seq)
      )
    )
    .limit(1);
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);

  try {
    await runBatch(db, [
      ...undoStateWrites(
        db,
        userId,
        card,
        answer,
        now,
        configFor(profile).version
      ),
      ...undoSessionWrites(db, session, card, added, answer, userId),
    ]);
  } catch (error) {
    if (!isUniqueViolation(error, "review_log")) {
      if (isStaleWrite(error) || isUniqueViolation(error, "study_session")) {
        throw conflict("state-changed");
      }
      throw error;
    }
  }
  return sessionView(db, await findSession(db, userId, session.id));
}
