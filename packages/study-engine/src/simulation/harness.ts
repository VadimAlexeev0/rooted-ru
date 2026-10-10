import type { EngineConfig, SessionLength } from "../config";
import { predictRecall } from "../fsrs";
import type { WordState } from "../fsrs";
import { levelSignalFor, updateLevelEstimate } from "../level";
import type { LevelEstimate } from "../level";
import type { Answer, RepeatInSession, ReviewResult } from "../review";
import { reviewWord } from "../review";
import { buildSession, shouldRepeat } from "../session";
import type { DueWord, NewCandidate, SessionCardPrompt } from "../session";

/**
 * A synthetic learner for the 90-day simulation. It is test tooling, not part
 * of the engine's public API.
 */
export interface LearnerProfile {
  seed: number;
  /** Rank the learner already knows with even odds before starting. */
  knownFrontier: number;
  /** Multiplies FSRS stability to get the learner's true memory. Below 1 forgets faster. */
  memoryFactor: number | ((day: number) => number);
  /** Chance of skipping a day entirely. */
  skipDayChance: number;
  /** Chance of closing a session part-way through. */
  abandonChance: number;
  sessionsPerDay: number;
  sessionLength: SessionLength;
  vocabularySize: number;
  days: number;
}

export interface AnswerRecord {
  day: number;
  at: Date;
  sessionId: number;
  wordId: string;
  prompt: SessionCardPrompt;
  result: ReviewResult;
}

export interface SessionRecord {
  id: number;
  day: number;
  startedAt: Date;
  recentRecall: number | null;
  newWordCap: number;
  newWords: number;
  plannedCards: number;
  cardsShown: number;
  repeatsAdded: number;
  repeatBudget: number;
  abandoned: boolean;
  /** Words introduced in this session that were never rated. */
  unratedIntros: string[];
}

export interface SimulationResult {
  answers: AnswerRecord[];
  sessions: SessionRecord[];
  states: Map<string, WordState>;
  level: LevelEstimate | null;
  end: Date;
}

const PRNG_MODULUS = 2_147_483_647;
const PRNG_MULTIPLIER = 48_271;

/** Park–Miller PRNG: deterministic, good enough for a simulation. */
export const prng = (seed: number): (() => number) => {
  let value = (Math.abs(Math.floor(seed)) % (PRNG_MODULUS - 1)) + 1;
  return () => {
    value = (value * PRNG_MULTIPLIER) % PRNG_MODULUS;
    return (value - 1) / (PRNG_MODULUS - 1);
  };
};

const START = new Date("2026-01-05T00:00:00Z");
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const CARD_MS = 15_000;
const RECENT_WINDOW = 60;
const MIN_RECENT = 20;
const CHOICES = 4;

interface QueuedCard {
  wordId: string;
  prompt: SessionCardPrompt;
  claimedKnown?: boolean;
}

/** Adds a repeat to the queue when the session's budget allows it. */
const queueRepeat = (
  queue: QueuedCard[],
  record: SessionRecord,
  wordId: string,
  repeat: RepeatInSession | null
) => {
  if (
    !(repeat && shouldRepeat(repeat, record.repeatsAdded, record.repeatBudget))
  ) {
    return;
  }
  if (!repeat.planned) {
    record.repeatsAdded += 1;
  }
  queue.splice(Math.min(repeat.afterCards, queue.length), 0, {
    claimedKnown: repeat.claimedKnown,
    prompt: repeat.prompt,
    wordId,
  });
};

export const simulate = (
  profile: LearnerProfile,
  config: EngineConfig
): SimulationResult => {
  const random = prng(profile.seed);
  const words = Array.from({ length: profile.vocabularySize }, (_, i) => ({
    id: `w${String(i + 1).padStart(5, "0")}`,
    rank: i + 1,
    root: `r${i % 997}`,
  }));
  const rankOf = new Map(words.map((w) => [w.id, w.rank]));
  // Prior knowledge is fixed per word up front.
  const knewBefore = new Set(
    words
      .filter(
        (w) =>
          random() <
          1 / (1 + Math.exp(-2.5 * Math.log(profile.knownFrontier / w.rank)))
      )
      .map((w) => w.id)
  );

  const states = new Map<string, WordState>();
  const answers: AnswerRecord[] = [];
  const sessions: SessionRecord[] = [];
  const recent: boolean[] = [];
  let level: LevelEstimate | null = null;

  const memoryFactor = (day: number) =>
    typeof profile.memoryFactor === "number"
      ? profile.memoryFactor
      : profile.memoryFactor(day);

  /** The learner's true chance of recalling a studied word right now. */
  const trueRecall = (state: WordState, now: Date, day: number): number =>
    predictRecall(
      { ...state, stability: state.stability * memoryFactor(day) },
      now,
      config
    );

  const answerFor = (
    card: QueuedCard,
    now: Date,
    day: number,
    introducedAt: Map<string, number>
  ): Answer => {
    const state = states.get(card.wordId) ?? null;
    const knew = knewBefore.has(card.wordId);
    if (card.prompt === "intro") {
      return { choice: knew ? "know" : "learn", prompt: "intro" };
    }
    let recallChance: number;
    if (state) {
      recallChance = trueRecall(state, now, day);
    } else if (knew) {
      recallChance = 0.95;
    } else {
      // Just introduced a few cards ago.
      const shownAt = introducedAt.get(card.wordId) ?? now.getTime();
      const minutes = (now.getTime() - shownAt) / 60_000;
      recallChance = 0.85 * memoryFactor(day) ** (minutes > 5 ? 2 : 1);
    }
    const recalled = random() < recallChance;
    if (card.prompt === "check") {
      // A multiple-choice check can be guessed.
      const correct = recalled || random() < 1 / CHOICES;
      return card.claimedKnown
        ? { claimedKnown: true, correct, prompt: "check" }
        : { correct, prompt: "check" };
    }
    return { prompt: "recall", remembered: recalled };
  };

  let sessionId = 0;
  for (let day = 0; day < profile.days; day += 1) {
    if (random() < profile.skipDayChance) {
      continue;
    }
    for (let s = 0; s < profile.sessionsPerDay; s += 1) {
      const hour = 8 + s * 6 + Math.floor(random() * 4);
      let now = new Date(START.getTime() + day * DAY_MS + hour * HOUR_MS);
      sessionId += 1;

      const dueStates: DueWord[] = [...states].map(([wordId, state]) => ({
        confusableKeys: [`root:${words[(rankOf.get(wordId) ?? 1) - 1]?.root}`],
        state,
        wordId,
      }));
      const candidates: NewCandidate[] = words
        .filter((w) => !states.has(w.id))
        .map((w) => ({
          confusableKeys: [`root:${w.root}`],
          frequencyRank: w.rank,
          wordId: w.id,
        }));
      const recentRecall =
        recent.length >= MIN_RECENT
          ? recent.filter(Boolean).length / recent.length
          : null;
      const built = buildSession({
        candidates,
        config,
        constraints: { length: profile.sessionLength, recentRecall },
        dueStates,
        levelEstimate: level,
        now,
      });

      const record: SessionRecord = {
        abandoned: false,
        cardsShown: 0,
        day,
        id: sessionId,
        newWordCap: built.composition.newWordCap,
        newWords: built.composition.newWords,
        plannedCards: built.composition.plannedCards,
        recentRecall,
        repeatBudget: built.composition.repeatBudget,
        repeatsAdded: 0,
        startedAt: now,
        unratedIntros: [],
      };
      sessions.push(record);

      const queue: QueuedCard[] = built.cards.map((c) => ({
        prompt: c.prompt,
        wordId: c.wordId,
      }));
      const introducedAt = new Map<string, number>();
      const abandonAt =
        random() < profile.abandonChance
          ? Math.floor(random() * queue.length)
          : Number.POSITIVE_INFINITY;

      while (queue.length > 0) {
        if (record.cardsShown >= abandonAt) {
          record.abandoned = true;
          break;
        }
        const card = queue.shift() as QueuedCard;
        record.cardsShown += 1;
        if (card.prompt === "intro") {
          introducedAt.set(card.wordId, now.getTime());
        }
        const answer = answerFor(card, now, day, introducedAt);
        const before = states.get(card.wordId) ?? null;
        const result = reviewWord(before, answer, now, config);
        answers.push({
          at: now,
          day,
          prompt: card.prompt,
          result,
          sessionId,
          wordId: card.wordId,
        });

        if (result.state) {
          states.set(card.wordId, result.state);
        }
        if (result.rating) {
          recent.push(result.rating !== "again");
          recent.splice(0, recent.length - RECENT_WINDOW);
        }
        const signal = levelSignalFor(
          before,
          answer,
          rankOf.get(card.wordId) ?? 1
        );
        if (signal) {
          level = updateLevelEstimate(level, signal, config);
        }

        queueRepeat(queue, record, card.wordId, result.repeatInSession);
        now = new Date(now.getTime() + CARD_MS);
      }

      record.unratedIntros = [...introducedAt.keys()].filter(
        (id) => !states.has(id)
      );
    }
  }

  return {
    answers,
    end: new Date(START.getTime() + profile.days * DAY_MS),
    level,
    sessions,
    states,
  };
};
