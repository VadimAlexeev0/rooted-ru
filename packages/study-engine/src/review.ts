import { Rating as FsrsRating } from "ts-fsrs";
import type { Grade } from "ts-fsrs";

import type { EngineConfig } from "./config";
import {
  addDays,
  elapsedDays,
  fromCard,
  intervalForStability,
  schedulerFor,
  toCard,
} from "./fsrs";
import type { WordState } from "./fsrs";

/** The four FSRS ratings, as stored in `review_log`. */
export type Rating = "again" | "hard" | "good" | "easy";

/** Card prompts. Type and Listen are v1 but their mapping is fixed now. */
export type CardPrompt = "intro" | "check" | "recall" | "type" | "listen";

/**
 * What the learner did on a card (product spec §4.3). The engine turns this
 * into at most one FSRS rating; nothing about timing is inferred.
 */
export type Answer =
  /** Intro card: "Learn it" or "I know this". */
  | { prompt: "intro"; choice: "learn" | "know" }
  /**
   * Multiple-choice check. `claimedKnown` is set when the check follows an
   * Intro answered "I know this".
   */
  | { prompt: "check"; correct: boolean; claimedKnown?: boolean }
  /** Show, then Forgot / Remembered. */
  | { prompt: "recall"; remembered: boolean }
  /** Typed answer: exact (ignoring stress and ё/е), a slip, or wrong. */
  | { prompt: "type"; result: "exact" | "slip" | "wrong" }
  /** Audio-only multiple choice. */
  | { prompt: "listen"; correct: boolean };

/** A card the session should add later on, as a fresh card instance. */
export interface RepeatInSession {
  /** How many cards to show before it. 0 means next. */
  afterCards: number;
  prompt: "intro" | "check";
  /** The check verifies an "I know this" claim. Pass it back in the answer. */
  claimedKnown?: boolean;
  /**
   * True for the check that always follows an Intro. `buildSession` already
   * reserved a slot for it, so it never counts against the repeat budget.
   */
  planned: boolean;
}

export interface ReviewResult {
  /** FSRS rating applied, or null when the answer doesn't schedule. */
  rating: Rating | null;
  /** State before the answer, kept in `review_log` so it can be undone. */
  before: WordState | null;
  /** State after the answer. Unchanged (possibly null) when rating is null. */
  state: WordState | null;
  /** Days since the last review, or null for a word's first rating. */
  elapsedDays: number | null;
  repeatInSession: RepeatInSession | null;
  engineVersion: string;
}

const fsrsRating: Record<Rating, Grade> = {
  again: FsrsRating.Again,
  easy: FsrsRating.Easy,
  good: FsrsRating.Good,
  hard: FsrsRating.Hard,
};

interface Mapping {
  rating: Rating | null;
  repeat: RepeatInSession | null;
}

/**
 * Maps an answer onto an FSRS rating and an in-session repeat, following
 * product spec §4.3. Hard comes only from typing and Easy only from a
 * verified "I know this", so both are objective.
 */
export const mapAnswer = (
  answer: Answer,
  hasState: boolean,
  config: EngineConfig
): Mapping => {
  const missed: Mapping = {
    rating: "again",
    repeat: {
      afterCards: config.repeat.afterMiss,
      planned: false,
      prompt: "check",
    },
  };
  switch (answer.prompt) {
    case "intro": {
      if (answer.choice === "know") {
        return {
          rating: null,
          repeat: {
            afterCards: 0,
            claimedKnown: true,
            planned: true,
            prompt: "check",
          },
        };
      }
      return {
        rating: null,
        repeat: {
          afterCards: config.repeat.afterIntro,
          planned: true,
          prompt: "check",
        },
      };
    }
    case "check": {
      // A claim is only verified on a word with no state; once a word has been
      // answered, a check is an ordinary check.
      if (answer.claimedKnown && !hasState) {
        if (answer.correct) {
          return { rating: "easy", repeat: null };
        }
        // "No problem, let's learn it": the intro again, and no rating.
        return {
          rating: null,
          repeat: { afterCards: 0, planned: false, prompt: "intro" },
        };
      }
      return answer.correct ? { rating: "good", repeat: null } : missed;
    }
    case "recall": {
      return answer.remembered ? { rating: "good", repeat: null } : missed;
    }
    case "type": {
      if (answer.result === "exact") {
        return { rating: "good", repeat: null };
      }
      return answer.result === "slip"
        ? { rating: "hard", repeat: null }
        : missed;
    }
    case "listen": {
      return answer.correct ? { rating: "good", repeat: null } : missed;
    }
    default: {
      const unknown: never = answer;
      throw new TypeError(`Unknown answer: ${JSON.stringify(unknown)}`);
    }
  }
};

/**
 * Applies one answer to one word. Pure: `now` is always passed in and the
 * input state is never mutated.
 *
 * A word has no state until an answer rates it, so an Intro alone (or a
 * failed "I know this") leaves a null state null.
 */
export const reviewWord = (
  state: WordState | null,
  answer: Answer,
  now: Date,
  config: EngineConfig
): ReviewResult => {
  const { rating, repeat } = mapAnswer(answer, state !== null, config);
  const base = {
    before: state,
    engineVersion: config.version,
    rating,
    repeatInSession: repeat,
  };
  if (!rating) {
    return { ...base, elapsedDays: null, state };
  }

  const scheduler = schedulerFor(config);
  const { card } = scheduler.next(toCard(state, now), now, fsrsRating[rating]);
  let next = fromCard(card, now);

  // Prior knowledge: a verified "I know this" starts with a high stability so
  // the word doesn't come back for weeks.
  if (state === null && rating === "easy") {
    const stability = Math.max(
      next.stability,
      config.priorKnowledge.minStabilityDays
    );
    const scheduledDays = intervalForStability(stability, config);
    next = {
      ...next,
      due: addDays(now, scheduledDays),
      phase: "review",
      scheduledDays,
      stability,
    };
  }

  return {
    ...base,
    elapsedDays: state ? elapsedDays(state, now) : null,
    state: next,
  };
};

/**
 * An answer given before the word's last review: an offline round on a
 * second device, synced after the first had moved on. It is rated and
 * logged, but the schedule stays where the later review left it.
 */
export const lateReview = (
  state: WordState,
  answer: Answer,
  config: EngineConfig
): ReviewResult => ({
  before: state,
  elapsedDays: null,
  engineVersion: config.version,
  rating: mapAnswer(answer, true, config).rating,
  repeatInSession: null,
  state,
});

/** Whether an answer at `at` predates the word's last review. */
export const isLate = (state: WordState | null, at: Date): boolean =>
  state !== null && at.getTime() < state.lastReview.getTime();
