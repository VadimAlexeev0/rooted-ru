import { ORPCError } from "@orpc/client";
import type { OfflineRound } from "@rooted-ru/api/study/sync";
import { gradeTyped } from "@rooted-ru/content";
import type { TypedResult } from "@rooted-ru/content";
import {
  buildSession,
  deriveStage,
  endOfLocalDay,
  localDate,
  reviewWord,
  shouldRepeat,
} from "@rooted-ru/study-engine";
import type {
  Answer,
  DueWord,
  NewCandidate,
  RepeatInSession,
  WordState,
} from "@rooted-ru/study-engine";

import type {
  AnswerResult,
  ApiInputs,
  ApiOutputs,
  CardAnswer,
  SessionView,
  StudyCard,
} from "../api";

// Rounds without a connection (plan step 11), built and graded on the
// device by the same engine the server runs, from the offline pack. These
// are pure functions over the device's offline data; the store keeps it
// and study.sync later replays each round on the server, which stays the
// authority. Mirrors packages/api/src/study/session.ts and answer.ts.

export type OfflinePack = ApiOutputs["study"]["pack"];
export type SyncInput = ApiInputs["study"]["sync"];
/** A round as study.sync takes it, with real dates. */
type OfflineRoundInput = OfflineRound;
type Prompt = StudyCard["prompt"];

export interface LocalCard {
  seq: number;
  sortKey: number;
  wordId: number;
  prompt: Prompt;
  source: StudyCard["source"];
  options: number[] | null;
  claimedKnown: boolean;
  planned: boolean;
  addedBy: number | null;
  answeredAt: Date | null;
}

export interface LocalAnswer {
  seq: number;
  answer: CardAnswer;
  answeredAt: Date;
  durationMs?: number;
}

export interface LocalRound {
  id: string;
  timeZone: string;
  startedAt: Date;
  expiresAt: Date;
  localDate: string;
  plannedCards: number;
  repeatBudget: number;
  repeatsUsed: number;
  status: "active" | "completed" | "expired";
  cards: LocalCard[];
  /** The answer each card holds now; an undone one is gone. */
  answers: LocalAnswer[];
  /** Saved results, so a retried answer gets the same reply. */
  results: Record<number, AnswerResult>;
  /** Attempt per seq: 1 once a card's answer was undone. */
  attempts: Record<number, number>;
  /** The latest answer, for undoing it once. */
  undo: {
    seq: number;
    before: WordState | null;
    added: number | null;
  } | null;
  /** Answers the server had at the last sync. */
  syncedAnswers: number;
}

export interface OfflineData {
  pack: OfflinePack | null;
  /**
   * Word states changed by offline answers since the pack was made; null
   * when an undo took a new word back to having none.
   */
  states: Record<number, WordState | null>;
  rounds: LocalRound[];
  /**
   * The latest answer given online, on this device. A pack made before it
   * no longer knows those words' states, so it's replaced when online.
   */
  studiedOnlineAt: Date | null;
}

export const emptyOfflineData = (): OfflineData => ({
  pack: null,
  rounds: [],
  states: {},
  studiedOnlineAt: null,
});

const conflict = (reason: string) =>
  new ORPCError("CONFLICT", { data: { reason }, message: reason });

const notFound = () => new ORPCError("NOT_FOUND");

/** Whether rounds can be built from the pack at `now`. */
export const packUsable = (data: OfflineData, now: Date) =>
  data.pack !== null && data.pack.until.getTime() > now.getTime();

/** A word's state on the device: offline answers over the pack. */
export function stateOf(data: OfflineData, wordId: number): WordState | null {
  if (wordId in data.states) {
    return data.states[wordId] ?? null;
  }
  return data.pack?.due.find((entry) => entry.wordId === wordId)?.state ?? null;
}

/** Studied words, offline answers included, for planning a round. */
function dueWords(data: OfflineData, pack: OfflinePack): DueWord[] {
  const keys = new Map(
    [...pack.due, ...pack.candidates].map((entry) => [
      entry.wordId,
      entry.confusableKeys,
    ])
  );
  const ids = new Set([
    ...pack.due.map((entry) => entry.wordId),
    ...Object.keys(data.states).map(Number),
  ]);
  return [...ids].flatMap((wordId) => {
    const state = stateOf(data, wordId);
    return state
      ? [{ confusableKeys: keys.get(wordId), state, wordId: String(wordId) }]
      : [];
  });
}

/** The round's status at `now`: past its day's end, it's expired. */
const settle = (round: LocalRound, now: Date): LocalRound =>
  round.status === "active" && round.expiresAt.getTime() <= now.getTime()
    ? { ...round, status: "expired" }
    : round;

const pending = (round: LocalRound) =>
  round.cards
    .filter((card) => card.answeredAt === null)
    .toSorted((a, b) => a.sortKey - b.sortKey);

/** The right option's place in a card's options, or null without one. */
const correctOptionOf = (options: number[] | null, wordId: number) => {
  const at = options?.indexOf(wordId) ?? -1;
  return at === -1 ? null : at;
};

/** The round as the study screen reads it, the same shape as the API's. */
export function roundView(round: LocalRound, pack: OfflinePack): SessionView {
  const ids = new Set(round.cards.map((card) => card.wordId));
  return {
    cards: round.cards
      .toSorted((a, b) => a.sortKey - b.sortKey)
      .map((card) => ({
        answered: card.answeredAt !== null,
        correctOption: correctOptionOf(card.options, card.wordId),
        forms: card.prompt === "type" ? (pack.forms[card.wordId] ?? []) : null,
        options:
          card.options?.map((id) => ({ gloss: pack.glosses[id] ?? null })) ??
          null,
        prompt: card.prompt,
        seq: card.seq,
        sortKey: card.sortKey,
        source: card.source,
        wordId: card.wordId,
      })),
    expiresAt: round.expiresAt,
    id: round.id,
    localDate: round.localDate,
    plannedCards: round.plannedCards,
    status: round.status,
    words: pack.words.filter((word) => ids.has(word.id)),
  };
}

/** A card's options, or a Recall card when the pack has none for it. */
function withOptions(
  pack: OfflinePack,
  wordId: number,
  prompt: Prompt
): { prompt: Prompt; options: number[] | null } {
  if (prompt !== "check" && prompt !== "listen") {
    return { options: null, prompt };
  }
  const options = pack.options[wordId];
  return options ? { options, prompt } : { options: null, prompt: "recall" };
}

/**
 * Starts a round on the device, or returns the one already running today.
 * Throws the server's "nothing-to-study" when there's nothing in it.
 */
export function startRound(
  data: OfflineData,
  input: { sessionId: string; timeZone: string },
  now: Date
): { data: OfflineData; round: LocalRound } {
  const { pack } = data;
  if (!(pack && packUsable(data, now))) {
    throw conflict("nothing-to-study");
  }
  const rounds = data.rounds.map((round) => settle(round, now));
  const running =
    rounds.find((round) => round.id === input.sessionId) ??
    rounds.find((round) => round.status === "active");
  if (running) {
    return { data: { ...data, rounds }, round: running };
  }
  const studied = new Set(
    Object.entries(data.states)
      .filter(([, state]) => state !== null)
      .map(([id]) => Number(id))
  );
  const candidates: NewCandidate[] = pack.candidates
    .filter((entry) => !studied.has(entry.wordId))
    .map((entry) => ({
      confusableKeys: entry.confusableKeys,
      frequencyRank: entry.frequencyRank,
      queued: entry.queued,
      wordId: String(entry.wordId),
    }));
  const built = buildSession({
    candidates,
    config: pack.config,
    constraints: {
      length: pack.sessionLength,
      recentRecall: pack.recentRecall,
      variants: pack.variants,
    },
    dueStates: dueWords(data, pack),
    levelEstimate: pack.level,
    now,
  });
  if (built.cards.length === 0) {
    throw conflict("nothing-to-study");
  }
  const round: LocalRound = {
    answers: [],
    attempts: {},
    cards: built.cards.map((card, index) => ({
      addedBy: null,
      answeredAt: null,
      claimedKnown: false,
      planned: false,
      seq: index + 1,
      sortKey: index + 1,
      source: card.source,
      wordId: Number(card.wordId),
      ...withOptions(pack, Number(card.wordId), card.prompt),
    })),
    expiresAt: endOfLocalDay(now, input.timeZone),
    id: input.sessionId,
    localDate: localDate(now, input.timeZone),
    plannedCards: built.composition.plannedCards,
    repeatBudget: built.composition.repeatBudget,
    repeatsUsed: 0,
    results: {},
    startedAt: now,
    status: "active",
    syncedAnswers: 0,
    timeZone: input.timeZone,
    undo: null,
  };
  return { data: { ...data, rounds: [...rounds, round] }, round };
}

/** Finds a round by id, settled at `now`. */
export function findRound(
  data: OfflineData,
  sessionId: string,
  now: Date
): LocalRound {
  const round = data.rounds.find((r) => r.id === sessionId);
  if (!round) {
    throw notFound();
  }
  return settle(round, now);
}

function toEngineAnswer(
  pack: OfflinePack,
  card: LocalCard,
  answer: CardAnswer
): { engine: Answer; typed: TypedResult | null } {
  if (answer.prompt !== card.prompt) {
    throw new ORPCError("BAD_REQUEST", {
      message: `card ${card.seq} is a ${card.prompt} card`,
    });
  }
  const picked = (choice: number) => card.options?.[choice] === card.wordId;
  switch (answer.prompt) {
    case "intro": {
      const choice = card.source === "repeat" ? "learn" : answer.choice;
      return { engine: { choice, prompt: "intro" }, typed: null };
    }
    case "check": {
      return {
        engine: {
          claimedKnown: card.claimedKnown,
          correct: picked(answer.choice),
          prompt: "check",
        },
        typed: null,
      };
    }
    case "recall": {
      return {
        engine: { prompt: "recall", remembered: answer.remembered },
        typed: null,
      };
    }
    case "type": {
      const lemma =
        pack.words.find((word) => word.id === card.wordId)?.lemma ?? "";
      const typed = gradeTyped(
        answer.typed,
        lemma,
        pack.forms[card.wordId] ?? []
      );
      return { engine: { prompt: "type", result: typed }, typed };
    }
    default: {
      return {
        engine: { correct: picked(answer.choice), prompt: "listen" },
        typed: null,
      };
    }
  }
}

/** Where a repeat shown after `afterCards` more cards sorts. */
function repeatSortKey(
  current: LocalCard,
  upcoming: LocalCard[],
  afterCards: number
): number {
  const before = afterCards === 0 ? current : upcoming[afterCards - 1];
  const after = upcoming[afterCards];
  if (!before) {
    return (upcoming.at(-1) ?? current).sortKey + 1;
  }
  return after ? (before.sortKey + after.sortKey) / 2 : before.sortKey + 1;
}

const replaceRound = (data: OfflineData, round: LocalRound): OfflineData => ({
  ...data,
  rounds: data.rounds.map((r) => (r.id === round.id ? round : r)),
});

/** Refuses an answer the round can't take, as the server would. */
function assertAnswerable(
  round: LocalRound,
  card: LocalCard,
  attempt: number
): LocalCard[] {
  if (round.status === "expired") {
    throw conflict("session-expired");
  }
  if (round.status === "completed") {
    throw conflict("session-closed");
  }
  if (card.answeredAt) {
    throw conflict("already-answered");
  }
  if (attempt !== (round.attempts[card.seq] ?? 0)) {
    throw new ORPCError("BAD_REQUEST", { message: "unexpected attempt" });
  }
  const [next, ...upcoming] = pending(round);
  if (next?.seq !== card.seq) {
    throw conflict("not-next");
  }
  return upcoming;
}

/** The repeat card a review asks for, if the round's budget allows it. */
function repeatCard(
  pack: OfflinePack,
  round: LocalRound,
  card: LocalCard,
  upcoming: LocalCard[],
  repeat: RepeatInSession | null
): LocalCard | null {
  if (
    !(repeat && shouldRepeat(repeat, round.repeatsUsed, round.repeatBudget))
  ) {
    return null;
  }
  return {
    addedBy: card.seq,
    answeredAt: null,
    claimedKnown: repeat.claimedKnown ?? false,
    planned: repeat.planned,
    seq: Math.max(...round.cards.map((c) => c.seq)) + 1,
    sortKey: repeatSortKey(card, upcoming, repeat.afterCards),
    source: "repeat",
    wordId: card.wordId,
    ...withOptions(pack, card.wordId, repeat.prompt),
  };
}

/** What the study screen hears back about an answer given on the device. */
function resultOf({
  added,
  attempt,
  before,
  card,
  completed,
  config,
  engine,
  review,
  typed,
}: {
  added: ReturnType<typeof roundView> | null;
  attempt: number;
  before: WordState | null;
  card: LocalCard;
  completed: boolean;
  config: OfflinePack["config"];
  engine: Answer;
  review: ReturnType<typeof reviewWord>;
  typed: AnswerResult["typed"];
}): AnswerResult {
  const correct =
    engine.prompt === "check" || engine.prompt === "listen"
      ? engine.correct
      : null;
  return {
    addedCard: added?.cards[0] ?? null,
    attempt,
    completed,
    correct,
    correctOption:
      correct === null ? null : (card.options ?? []).indexOf(card.wordId),
    due: review.state?.due ?? null,
    previousStage: deriveStage(before, config),
    rating: review.rating,
    replayed: false,
    seq: card.seq,
    stage: deriveStage(review.state, config),
    typed,
  };
}

/** Applies one answer on the device, the way answerCard does on the server. */
export function answerRound(
  data: OfflineData,
  input: {
    sessionId: string;
    seq: number;
    attempt: number;
    answer: CardAnswer;
    durationMs?: number;
  },
  now: Date
): { data: OfflineData; result: AnswerResult } {
  const { pack } = data;
  const round = findRound(data, input.sessionId, now);
  const card = round.cards.find((c) => c.seq === input.seq);
  if (!(pack && card)) {
    throw notFound();
  }
  const saved = round.results[card.seq];
  if (card.answeredAt && saved && saved.attempt === input.attempt) {
    return { data, result: { ...saved, replayed: true } };
  }
  const upcoming = assertAnswerable(round, card, input.attempt);
  const { config } = pack;
  const { engine, typed } = toEngineAnswer(pack, card, input.answer);
  const before = stateOf(data, card.wordId);
  const review = reviewWord(before, engine, now, config);
  const added = repeatCard(pack, round, card, upcoming, review.repeatInSession);
  const completed = upcoming.length === 0 && added === null;
  const result = resultOf({
    added: added ? roundView({ ...round, cards: [added] }, pack) : null,
    attempt: input.attempt,
    before,
    card,
    completed,
    config,
    engine,
    review,
    typed,
  });
  const next: LocalRound = {
    ...round,
    answers: [
      ...round.answers.filter((a) => a.seq !== card.seq),
      {
        answer: input.answer,
        answeredAt: now,
        durationMs: input.durationMs,
        seq: card.seq,
      },
    ],
    cards: [
      ...round.cards.map((c) =>
        c.seq === card.seq ? { ...c, answeredAt: now } : c
      ),
      ...(added ? [added] : []),
    ],
    repeatsUsed: round.repeatsUsed + (added && !added.planned ? 1 : 0),
    results: { ...round.results, [card.seq]: result },
    status: completed ? "completed" : round.status,
    undo: { added: added?.seq ?? null, before, seq: card.seq },
  };
  const states =
    review.rating && review.state
      ? { ...data.states, [card.wordId]: review.state }
      : data.states;
  return { data: { ...replaceRound(data, next), states }, result };
}

/** Undoes the round's latest answer, once, as undoAnswer does. */
export function undoRound(
  data: OfflineData,
  input: { sessionId: string; seq: number },
  now: Date
): { data: OfflineData; round: LocalRound } {
  const round = findRound(data, input.sessionId, now);
  const card = round.cards.find((c) => c.seq === input.seq);
  if (!card) {
    throw notFound();
  }
  const { undo } = round;
  if (!undo || undo.seq !== card.seq) {
    // Already undone (a retry), or not the latest answer.
    if ((round.attempts[card.seq] ?? 0) === 1 && !card.answeredAt) {
      return { data, round };
    }
    throw conflict("too-late");
  }
  if (round.status === "expired") {
    throw conflict("session-expired");
  }
  const added = round.cards.find((c) => c.seq === undo.added);
  const next: LocalRound = {
    ...round,
    answers: round.answers.filter((a) => a.seq !== card.seq),
    attempts: { ...round.attempts, [card.seq]: 1 },
    cards: round.cards
      .filter((c) => c.seq !== undo.added)
      .map((c) => (c.seq === card.seq ? { ...c, answeredAt: null } : c)),
    repeatsUsed: round.repeatsUsed - (added && !added.planned ? 1 : 0),
    status: "active",
    undo: null,
  };
  const { [card.seq]: _undone, ...results } = round.results;
  const states = { ...data.states, [card.wordId]: undo.before };
  return {
    data: { ...replaceRound(data, { ...next, results }), states },
    round: { ...next, results },
  };
}

/** A round as study.sync takes it. */
export function syncRound(round: LocalRound): OfflineRoundInput {
  return {
    answers: round.answers
      .toSorted((a, b) => a.answeredAt.getTime() - b.answeredAt.getTime())
      .map((answer) => ({
        answer: answer.answer,
        answeredAt: answer.answeredAt,
        durationMs: answer.durationMs,
        seq: answer.seq,
      })),
    cards: round.cards.map((card) => ({
      addedBy: card.addedBy,
      claimedKnown: card.claimedKnown,
      options: card.options,
      planned: card.planned,
      prompt: card.prompt,
      seq: card.seq,
      sortKey: card.sortKey,
      source: card.source,
      wordId: card.wordId,
    })),
    sessionId: round.id,
    startedAt: round.startedAt,
    timeZone: round.timeZone,
  };
}

/** Rounds with answers the server hasn't had yet. */
export const unsynced = (data: OfflineData) =>
  data.rounds.filter((round) => round.answers.length > round.syncedAnswers);

/** What Today shows offline: words due now and rounds finished today. */
export function offlineToday(data: OfflineData, now: Date, timeZone: string) {
  const today = localDate(now, timeZone);
  const { pack } = data;
  const due = pack
    ? dueWords(data, pack).filter(
        (entry) => entry.state.due.getTime() <= now.getTime()
      ).length
    : 0;
  return {
    due,
    ready: packUsable(data, now),
    roundsToday: data.rounds.filter(
      (round) => round.localDate === today && round.status === "completed"
    ).length,
    running:
      data.rounds.find((round) => settle(round, now).status === "active") ??
      null,
    until: pack?.until ?? null,
    waiting: unsynced(data).length,
  };
}
