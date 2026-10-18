/* oxlint-disable no-await-in-loop -- a learner's days, rounds and answers happen one after another */
import { answerCard, undoAnswer } from "@rooted-ru/api/study/answer";
import type { AnswerResult, CardAnswer } from "@rooted-ru/api/study/answer";
import { startSession } from "@rooted-ru/api/study/session";
import {
  configFor,
  loadProfile,
  toWordState,
} from "@rooted-ru/api/study/state";
import { tuneLearner } from "@rooted-ru/api/study/tune";
import type { CardView, SessionView } from "@rooted-ru/api/study/view";
import type { Database } from "@rooted-ru/db";
import { userWordState } from "@rooted-ru/db/schema/study";
import {
  defaultConfig,
  predictRecall,
  reviewWord,
} from "@rooted-ru/study-engine";
import type {
  Answer,
  EngineConfig,
  FitResult,
  ReviewResult,
  WordState,
} from "@rooted-ru/study-engine";
import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";

import { dateIn, instantAt, shiftDate } from "./clock";

// A synthetic learner who studies through the server's own study functions
// with a simulated clock: no HTTP, no browser. They answer from a hidden
// memory (the FSRS state the default weights give, scaled by how good their
// memory is: the server never sees it, and fitting weights doesn't change
// it), and keep a shadow copy of every word's state worked out with the pure
// engine from the answers they gave. The server must always agree with it.

export interface SessionPlan {
  /** Minutes past local midnight the session starts; past 1440 is tomorrow. */
  at: number;
  /** Stops after this many cards and leaves the round. */
  abandonAfter?: number;
}

export interface Persona {
  /** False keeps the default FSRS weights: no weekly fit. */
  tune?: boolean;
  name: string;
  /** What the persona is for, for the report. */
  about: string;
  seed: number;
  days: number;
  /** Day 0 as a local date. */
  start: string;
  /** Rank the learner knew with even odds before starting. */
  knownFrontier: number;
  timeZone: (day: number) => string;
  /** Scales their true memory: below 1 forgets faster than FSRS expects. */
  memoryFactor: (day: number) => number;
  sessions: (day: number, random: () => number) => SessionPlan[];
  /** Chances, per answer, of submitting twice or undoing and answering again. */
  messy?: { doubleSubmit: number; undo: number };
}

/** One answer the learner gave, as they saw it. */
export interface AnswerRecord {
  day: number;
  at: Date;
  sessionId: string;
  wordId: number;
  prompt: CardView["prompt"];
  source: CardView["source"];
  rating: ReviewResult["rating"];
  /** Whether the learner really recalled it (null for Intro cards). */
  recalled: boolean | null;
  /** Days since the last review, for words that had a state. */
  elapsedDays: number | null;
}

export interface SessionRecord {
  id: string;
  day: number;
  startedAt: Date;
  timeZone: string;
  localDate: string;
  plannedCards: number;
  cards: number;
  newWords: number;
  repeatsAdded: number;
  completed: boolean;
  abandoned: boolean;
  /** Ran past local midnight and was closed by the server. */
  expired: boolean;
  /** Words met on an Intro card that the round never rated. */
  unratedIntros: number[];
}

export interface LearnerRun {
  userId: string;
  /** The learner's engine config: the server's, refitted weekly. */
  config: EngineConfig;
  shadow: Map<number, WordState>;
  /** The learner's real memory of each word, under the default weights. */
  truth: Map<number, WordState>;
  /** Weekly fits, as the cron runs them. */
  fits: { day: number; fit: FitResult | null }[];
  answers: AnswerRecord[];
  sessions: SessionRecord[];
  /** Days the learner had nothing to study when they opened the app. */
  emptyStarts: { day: number; at: Date }[];
  /** Problems found while studying, e.g. a state that disagreed with the shadow. */
  problems: string[];
}

export interface DayContext {
  day: number;
  date: string;
  timeZone: string;
  /** Late in the learner's day, after their last session. */
  at: Date;
  run: LearnerRun;
}

const CHOICE_GUESS = 0.25;

/** Park–Miller PRNG, so every run deals the same days. */
/** Runs started in this test file, for session ids unique to each run. */
let runsInFile = 0;

export function prng(seed: number): () => number {
  let value = (Math.abs(Math.floor(seed)) % 2_147_483_646) + 1;
  return () => {
    value = (value * 48_271) % 2_147_483_647;
    return (value - 1) / 2_147_483_646;
  };
}

const reasonOf = (error: unknown): string | null => {
  if (typeof error !== "object" || error === null || !("data" in error)) {
    return null;
  }
  const { data } = error as { data?: { reason?: string } };
  return data?.reason ?? null;
};

const close = (x: number, y: number) =>
  Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x));

/** Field-by-field, with a little room for the float columns' round trip. */
/**
 * The same answers behind both states: a weekly refit recomputes stability,
 * difficulty and due, never what happened.
 */
export function sameHistory(a: WordState, b: WordState): boolean {
  return (
    a.lastReview.getTime() === b.lastReview.getTime() &&
    a.reps === b.reps &&
    a.lapses === b.lapses &&
    a.phase === b.phase &&
    a.learningStep === b.learningStep
  );
}

export function sameState(a: WordState, b: WordState): boolean {
  return (
    a.due.getTime() === b.due.getTime() &&
    a.lastReview.getTime() === b.lastReview.getTime() &&
    close(a.stability, b.stability) &&
    close(a.difficulty, b.difficulty) &&
    a.reps === b.reps &&
    a.lapses === b.lapses &&
    a.phase === b.phase &&
    a.learningStep === b.learningStep &&
    a.scheduledDays === b.scheduledDays
  );
}

export const describeState = (state: WordState | null | undefined) =>
  state
    ? `${state.phase} s=${state.stability.toFixed(3)} d=${state.difficulty.toFixed(3)} reps=${state.reps} lapses=${state.lapses} due=${state.due.toISOString()}`
    : "none";

interface WordInfo {
  rank: number;
  bare: string;
}

export interface LifecycleHooks {
  /** After the learner's last session of each day (or a day off). */
  endOfDay?: (context: DayContext) => Promise<void>;
}

/** Signs a learner up through Better Auth and returns their user id. */
export async function newLearnerId(name: string): Promise<string> {
  const { signUp } = await import("../accounts");
  const response = await signUp(name);
  const body = (await response.json()) as { user?: { id?: string } };
  if (!body.user?.id) {
    throw new Error(`sign-up failed: ${JSON.stringify(body)}`);
  }
  return body.user.id;
}

const inOrder = (cards: CardView[]) =>
  cards.toSorted((a, b) => a.sortKey - b.sortKey);

/** Marks a card answered and adds the card the answer brought, if any. */
function afterAnswer(
  cards: CardView[],
  seq: number,
  result: AnswerResult
): CardView[] {
  const next = cards.map((c) => (c.seq === seq ? { ...c, answered: true } : c));
  return result.addedCard ? inOrder([...next, result.addedCard]) : next;
}

function newRecord(
  session: SessionView,
  day: number,
  startedAt: Date,
  timeZone: string
): SessionRecord {
  return {
    abandoned: false,
    cards: 0,
    completed: session.status === "completed",
    day,
    expired: false,
    id: session.id,
    localDate: session.localDate,
    newWords: 0,
    plannedCards: session.plannedCards,
    repeatsAdded: 0,
    startedAt,
    timeZone,
    unratedIntros: [],
  };
}

async function cardRow(sessionId: string, seq: number) {
  const row = await env.DB.prepare(
    "select options, claimed_known as claimedKnown from study_session_card where session_id = ? and seq = ?"
  )
    .bind(sessionId, seq)
    .first<{ options: string | null; claimedKnown: number }>();
  return {
    claimedKnown: Boolean(row?.claimedKnown),
    options: JSON.parse(row?.options ?? "null") as number[] | null,
  };
}

async function storedState(
  db: Database,
  userId: string,
  wordId: number
): Promise<WordState | null> {
  const [row] = await db
    .select()
    .from(userWordState)
    .where(
      and(eq(userWordState.userId, userId), eq(userWordState.wordId, wordId))
    )
    .limit(1);
  return row ? toWordState(row) : null;
}

export async function runLearner(
  db: Database,
  persona: Persona,
  hooks: LifecycleHooks = {}
): Promise<LearnerRun> {
  const random = prng(persona.seed);
  const userId = await newLearnerId(persona.name);
  const words = new Map<number, WordInfo>();
  const known = new Map<number, boolean>();
  const run: LearnerRun = {
    answers: [],
    config: configFor({ targetRecall: 0.9 } as Parameters<typeof configFor>[0]),
    emptyStarts: [],
    fits: [],
    problems: [],
    sessions: [],
    shadow: new Map(),
    truth: new Map(),
    userId,
  };
  /** Truth before each word's latest answer, for putting back on undo. */
  const truthBefore = new Map<number, WordState | null>();
  const problem = (message: string) => {
    if (run.problems.length < 200) {
      run.problems.push(message);
    }
  };

  async function wordInfo(wordId: number): Promise<WordInfo> {
    let info = words.get(wordId);
    if (!info) {
      const row = await env.DB.prepare(
        "select frequency_rank as rank, bare from word where id = ?"
      )
        .bind(wordId)
        .first<WordInfo>();
      info = row ?? { bare: "", rank: 1 };
      words.set(wordId, info);
    }
    return info;
  }

  /** Prior knowledge, fixed per word the first time it comes up. */
  function knewBefore(wordId: number, rank: number): boolean {
    let knew = known.get(wordId);
    if (knew === undefined) {
      const odds =
        1 / (1 + Math.exp(-2.5 * Math.log(persona.knownFrontier / rank)));
      knew = random() < odds;
      known.set(wordId, knew);
    }
    return knew;
  }

  /** The learner's answer, and the engine answer it should be graded as. */
  async function decide(
    session: SessionView,
    card: CardView,
    now: Date,
    day: number,
    introducedAt: Map<number, number>,
    flip: boolean
  ): Promise<{ answer: CardAnswer; engine: Answer; recalled: boolean | null }> {
    const info = await wordInfo(card.wordId);
    const knew = knewBefore(card.wordId, info.rank);
    if (card.prompt === "intro") {
      const choice = knew === flip ? "learn" : "know";
      // A reopened intro only offers "Learn it"; a stale tap still counts so.
      const engineChoice = card.source === "repeat" ? "learn" : choice;
      return {
        answer: { choice, prompt: "intro" },
        engine: { choice: engineChoice, prompt: "intro" },
        recalled: null,
      };
    }
    const state = run.truth.get(card.wordId) ?? null;
    const factor = persona.memoryFactor(day);
    let chance: number;
    if (state) {
      chance = predictRecall(
        { ...state, stability: state.stability * factor },
        now,
        defaultConfig
      );
    } else if (knew) {
      chance = 0.95;
    } else {
      const minutes =
        (now.getTime() - (introducedAt.get(card.wordId) ?? now.getTime())) /
        60_000;
      chance = 0.85 * factor ** (minutes > 5 ? 2 : 1);
    }
    const recalled = random() < chance !== flip;
    if (card.prompt === "recall") {
      return {
        answer: { prompt: "recall", remembered: recalled },
        engine: { prompt: "recall", remembered: recalled },
        recalled,
      };
    }
    if (card.prompt === "type") {
      return {
        answer: { prompt: "type", typed: recalled ? info.bare : "ъъъ" },
        engine: { prompt: "type", result: recalled ? "exact" : "wrong" },
        recalled,
      };
    }
    const row = await cardRow(session.id, card.seq);
    const options = row.options ?? [];
    const right = options.indexOf(card.wordId);
    if (right === -1) {
      problem(
        `${card.prompt} card ${session.id}#${card.seq} has no right option`
      );
    }
    let choice = right;
    if (!recalled) {
      // A guess, which can land on the right one.
      choice =
        random() < CHOICE_GUESS
          ? right
          : (right + 1 + Math.floor(random() * (options.length - 1))) %
            options.length;
    }
    const correct = choice === right;
    if (card.prompt === "listen") {
      return {
        answer: { choice, prompt: "listen" },
        engine: { correct, prompt: "listen" },
        recalled,
      };
    }
    return {
      answer: { choice, prompt: "check" },
      engine: { claimedKnown: row.claimedKnown, correct, prompt: "check" },
      recalled,
    };
  }

  /** Checks one answer against the pure engine run on the shadow state. */
  async function settle(
    card: CardView,
    engine: Answer,
    result: AnswerResult,
    now: Date
  ) {
    const before = run.shadow.get(card.wordId) ?? null;
    const expected = reviewWord(before, engine, now, run.config);
    const truth = run.truth.get(card.wordId) ?? null;
    truthBefore.set(card.wordId, truth);
    const real = reviewWord(truth, engine, now, defaultConfig).state ?? truth;
    if (real) {
      run.truth.set(card.wordId, real);
    }
    if (expected.rating !== result.rating) {
      problem(
        `word ${card.wordId} ${card.prompt}: rated ${result.rating}, engine says ${expected.rating}`
      );
    }
    const after = expected.state ?? before;
    if (after) {
      run.shadow.set(card.wordId, after);
    }
    const stored = await storedState(db, userId, card.wordId);
    const agree = after && stored ? sameState(after, stored) : after === stored;
    if (!agree) {
      problem(
        `word ${card.wordId} after ${card.prompt} at ${now.toISOString()}: stored ${describeState(stored)}, engine ${describeState(after)}`
      );
      if (stored) {
        // Follow the server so one slip doesn't flood the report.
        run.shadow.set(card.wordId, stored);
      }
    }
    return { before, expected };
  }

  async function reviewLogCount(): Promise<number> {
    const row = await env.DB.prepare(
      "select count(*) as n from review_log where user_id = ?"
    )
      .bind(userId)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  // Session ids seed each round's Check options, so they come from the
  // persona and the run's place in the file: a run repeats exactly, and a
  // control run of the same persona never reuses an id.
  runsInFile += 1;
  const runPrefix = (persona.seed * 1000 + runsInFile)
    .toString(16)
    .padStart(8, "0");
  let rounds = 0;
  const nextSessionId = () => {
    rounds += 1;
    const tail = rounds.toString(16).padStart(12, "0");
    return `${runPrefix.slice(-8)}-0000-4000-8000-${tail}`;
  };

  /** Starts a round, or returns null when there's nothing to study. */
  async function startRound(
    day: number,
    timeZone: string,
    now: Date
  ): Promise<SessionView | null> {
    let session: SessionView;
    try {
      session = await startSession(
        db,
        userId,
        { sessionId: nextSessionId(), timeZone },
        now,
        true
      );
    } catch (error) {
      if (reasonOf(error) === "nothing-to-study") {
        run.emptyStarts.push({ at: now, day });
        return null;
      }
      throw error;
    }
    if (persona.messy) {
      // A doubled tap on Start: the same id gives back the same round.
      const again = await startSession(
        db,
        userId,
        { sessionId: session.id, timeZone },
        now,
        true
      );
      if (
        again.id !== session.id ||
        again.cards.length !== session.cards.length
      ) {
        problem(`restarting ${session.id} gave a different round`);
      }
    }
    const expectedDate = dateIn(now, timeZone);
    if (
      session.localDate !== expectedDate &&
      session.cards.every((c) => !c.answered)
    ) {
      problem(
        `session ${session.id} started ${now.toISOString()} in ${timeZone} counts toward ${session.localDate}, not ${expectedDate}`
      );
    }
    return session;
  }

  /** Answers a card; null when the round closed at midnight first. */
  async function submit(
    session: SessionView,
    card: CardView,
    answer: CardAnswer,
    attempt: number,
    now: Date
  ): Promise<AnswerResult | null> {
    try {
      return await answerCard(
        db,
        userId,
        { answer, attempt, seq: card.seq, sessionId: session.id },
        now
      );
    } catch (error) {
      if (reasonOf(error) === "session-expired") {
        return null;
      }
      throw error;
    }
  }

  function recordAnswer(
    day: number,
    now: Date,
    sessionId: string,
    card: CardView,
    before: WordState | null,
    result: AnswerResult,
    recalled: boolean | null
  ) {
    run.answers.push({
      at: now,
      day,
      elapsedDays: before
        ? (now.getTime() - before.lastReview.getTime()) / 86_400_000
        : null,
      prompt: card.prompt,
      rating: result.rating,
      recalled,
      sessionId,
      source: card.source,
      wordId: card.wordId,
    });
  }

  /** A doubled tap on an answer replays it without writing again. */
  async function doubleTap(
    sessionId: string,
    card: CardView,
    answer: CardAnswer,
    result: AnswerResult,
    now: Date
  ) {
    const where = `${sessionId}#${card.seq}`;
    const logs = await reviewLogCount();
    const replay = await answerCard(
      db,
      userId,
      { answer, attempt: 0, seq: card.seq, sessionId },
      now
    );
    if (!replay.replayed || replay.rating !== result.rating) {
      problem(`a doubled submit on ${where} was not a replay`);
    }
    if ((await reviewLogCount()) !== logs) {
      problem(`a doubled submit on ${where} wrote a log`);
    }
  }

  type Redo =
    | { kind: "redone"; cards: CardView[]; now: Date; result: AnswerResult }
    | { kind: "stuck"; cards: CardView[] }
    | { kind: "expired" };

  /** A mis-tap: undo, check the word is put back, then answer the other way. */
  async function undoAndRedo(
    day: number,
    session: SessionView,
    card: CardView,
    before: WordState | null,
    introducedAt: Map<number, number>,
    undoneAt: Date
  ): Promise<Redo> {
    const view = await undoAnswer(
      db,
      userId,
      { seq: card.seq, sessionId: session.id },
      undoneAt
    );
    if (before) {
      run.shadow.set(card.wordId, before);
    } else {
      run.shadow.delete(card.wordId);
    }
    const truth = truthBefore.get(card.wordId) ?? null;
    if (truth) {
      run.truth.set(card.wordId, truth);
    } else {
      run.truth.delete(card.wordId);
    }
    const restored = await storedState(db, userId, card.wordId);
    if (
      before ? !(restored && sameState(before, restored)) : restored !== null
    ) {
      problem(
        `undo on word ${card.wordId} left ${describeState(restored)}, expected ${describeState(before)}`
      );
    }
    run.answers.pop();
    const cards = inOrder(view.cards);
    const reopened = cards.find((c) => c.seq === card.seq);
    if (!reopened || reopened.answered) {
      problem(`undo on ${session.id}#${card.seq} didn't reopen the card`);
      return { cards, kind: "stuck" };
    }
    const now = new Date(undoneAt.getTime() + 4000);
    const second = await decide(session, card, now, day, introducedAt, true);
    // Midnight can pass between the undo and the new answer.
    const result = await submit(session, card, second.answer, 1, now);
    if (!result) {
      return { kind: "expired" };
    }
    await settle(card, second.engine, result, now);
    recordAnswer(day, now, session.id, card, before, result, second.recalled);
    return { cards, kind: "redone", now, result };
  }

  /** Notes the new words a round met but never rated, and a stalled round. */
  function closeRecord(
    record: SessionRecord,
    introducedAt: Map<number, number>
  ) {
    const rated = new Set(
      run.answers
        .filter((a) => a.sessionId === record.id && a.rating)
        .map((a) => a.wordId)
    );
    record.unratedIntros = [...introducedAt.keys()].filter(
      (id) => !(rated.has(id) || run.shadow.has(id))
    );
    if (!(record.abandoned || record.expired || record.completed)) {
      problem(`session ${record.id} ran out of cards without completing`);
    }
  }

  /** Plays one round; returns the clock after it. */
  async function playSession(
    day: number,
    plan: SessionPlan,
    timeZone: string,
    startAt: Date
  ): Promise<Date> {
    let now = startAt;
    const session = await startRound(day, timeZone, now);
    if (!session) {
      return now;
    }
    const record = newRecord(session, day, now, timeZone);
    run.sessions.push(record);

    let cards = inOrder(session.cards);
    const introducedAt = new Map<number, number>();
    for (;;) {
      const card = cards.find((c) => !c.answered);
      if (!card) {
        break;
      }
      if (
        plan.abandonAfter !== undefined &&
        record.cards >= plan.abandonAfter
      ) {
        record.abandoned = true;
        break;
      }
      if (card.prompt === "intro") {
        introducedAt.set(card.wordId, now.getTime());
        record.newWords += 1;
      }
      const before = run.shadow.get(card.wordId) ?? null;
      const first = await decide(session, card, now, day, introducedAt, false);
      let result = await submit(session, card, first.answer, 0, now);
      if (!result) {
        // The round ran past local midnight; the app starts today's.
        record.expired = true;
        break;
      }
      record.cards += 1;
      await settle(card, first.engine, result, now);
      recordAnswer(day, now, session.id, card, before, result, first.recalled);

      if (persona.messy && random() < persona.messy.doubleSubmit) {
        await doubleTap(session.id, card, first.answer, result, now);
      }
      if (
        persona.messy &&
        card.prompt !== "intro" &&
        random() < persona.messy.undo
      ) {
        const redo = await undoAndRedo(
          day,
          session,
          card,
          before,
          introducedAt,
          now
        );
        if (redo.kind === "expired") {
          record.expired = true;
          break;
        }
        ({ cards } = redo);
        if (redo.kind === "stuck") {
          continue;
        }
        ({ now, result } = redo);
      }

      cards = afterAnswer(cards, card.seq, result);
      if (result.addedCard?.source === "repeat") {
        record.repeatsAdded += 1;
      }
      record.completed ||= result.completed;
      now = new Date(now.getTime() + 9000 + Math.floor(random() * 12_000));
    }

    closeRecord(record, introducedAt);
    return now;
  }

  let clock = new Date(0);
  for (let day = 0; day < persona.days; day += 1) {
    const date = shiftDate(persona.start, day);
    const timeZone = persona.timeZone(day);
    for (const plan of persona.sessions(day, random)) {
      let start = instantAt(date, plan.at, timeZone);
      if (start <= clock) {
        // Flying west can repeat local hours; time itself never runs back.
        start = new Date(clock.getTime() + 60_000);
      }
      clock = await playSession(day, plan, timeZone, start);
      const last = run.sessions.at(-1);
      if (last?.expired) {
        // Carry on with the new day's round straight away.
        clock = await playSession(
          day,
          { at: plan.at },
          timeZone,
          new Date(clock.getTime() + 30_000)
        );
      }
    }
    let at = instantAt(date, 23 * 60 + 30, timeZone);
    if (at <= clock) {
      at = new Date(clock.getTime() + 60_000);
    }
    if (day % 7 === 6 && persona.tune !== false) {
      // The cron's weekly fit, then rounds use whatever it settled on.
      run.fits.push({ day, fit: await tuneLearner(db, userId, at) });
      const profile = await loadProfile(db, userId);
      if (profile) {
        run.config = configFor(profile);
      }
      // A kept fit recomputed every word's memory on the server.
      const stored = await db
        .select()
        .from(userWordState)
        .where(eq(userWordState.userId, userId));
      for (const row of stored) {
        run.shadow.set(row.wordId, toWordState(row));
      }
    }
    await hooks.endOfDay?.({
      at,
      date: dateIn(at, timeZone),
      day,
      run,
      timeZone,
    });
  }
  if (persona.name && !(await loadProfile(db, userId))) {
    problem("the learner never got a profile");
  }
  return run;
}
