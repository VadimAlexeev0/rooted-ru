import { createEmptyCard, fsrs, State } from "ts-fsrs";
import type { Card, FSRS } from "ts-fsrs";

import type { EngineConfig } from "./config";

/** FSRS memory phase of a word that has been answered at least once. */
export type MemoryPhase = "learning" | "review" | "relearning";

/**
 * Persisted learning state of one word for one learner. It only exists once
 * the word has been answered; a word that was only shown has no state.
 * All fields are plain values so they map straight onto `user_word_state`.
 */
export interface WordState {
  phase: MemoryPhase;
  /** Days until predicted recall falls to 90%. */
  stability: number;
  /** FSRS difficulty, 1 (easy) to 10 (hard). */
  difficulty: number;
  due: Date;
  lastReview: Date;
  /** Interval FSRS chose at the last review, in whole days (0 while in steps). */
  scheduledDays: number;
  /** Index into the (re)learning steps while phase is learning or relearning. */
  learningStep: number;
  reps: number;
  lapses: number;
}

const DAY_MS = 86_400_000;

const schedulers = new WeakMap<EngineConfig, FSRS>();

/** The ts-fsrs scheduler for a config, built once per config object. */
export const schedulerFor = (config: EngineConfig): FSRS => {
  let scheduler = schedulers.get(config);
  if (!scheduler) {
    scheduler = fsrs({
      // Spreads words learned together over nearby days instead of one.
      enable_fuzz: true,
      enable_short_term: true,
      learning_steps: [...config.fsrs.learningSteps],
      maximum_interval: config.fsrs.maximumIntervalDays,
      relearning_steps: [...config.fsrs.relearningSteps],
      request_retention: config.fsrs.targetRecall,
      ...(config.fsrs.weights ? { w: [...config.fsrs.weights] } : {}),
    });
    schedulers.set(config, scheduler);
  }
  return scheduler;
};

const phaseToState: Record<MemoryPhase, State> = {
  learning: State.Learning,
  relearning: State.Relearning,
  review: State.Review,
};

export const toCard = (state: WordState | null, now: Date): Card => {
  if (!state) {
    return createEmptyCard(now);
  }
  return {
    difficulty: state.difficulty,
    due: new Date(state.due),
    elapsed_days: 0,
    lapses: state.lapses,
    last_review: new Date(state.lastReview),
    learning_steps: state.learningStep,
    reps: state.reps,
    scheduled_days: state.scheduledDays,
    stability: state.stability,
    state: phaseToState[state.phase],
  };
};

export const fromCard = (card: Card, reviewedAt: Date): WordState => {
  let phase: MemoryPhase = "review";
  if (card.state === State.Learning || card.state === State.New) {
    phase = "learning";
  } else if (card.state === State.Relearning) {
    phase = "relearning";
  }
  return {
    difficulty: card.difficulty,
    due: new Date(card.due),
    lapses: card.lapses,
    lastReview: new Date(reviewedAt),
    learningStep: card.learning_steps,
    phase,
    reps: card.reps,
    scheduledDays: card.scheduled_days,
    stability: card.stability,
  };
};

/** Days since the last review, as a fraction. Never negative. */
export const elapsedDays = (state: WordState, now: Date): number =>
  Math.max(0, (now.getTime() - state.lastReview.getTime()) / DAY_MS);

/**
 * Probability (0–1) that the learner recalls the word right now, from the
 * FSRS forgetting curve. A word with no state has no prediction.
 */
export const predictRecall = (
  state: WordState,
  now: Date,
  config: EngineConfig
): number =>
  schedulerFor(config).forgetting_curve(
    elapsedDays(state, now),
    state.stability
  );

/**
 * "You'd likely recall N words today": the sum of predicted recall over every
 * word the learner has studied.
 */
export const recallToday = (
  states: Iterable<WordState>,
  now: Date,
  config: EngineConfig
): number => {
  let total = 0;
  for (const state of states) {
    total += predictRecall(state, now, config);
  }
  return total;
};

/** Whole-day FSRS interval for a stability, at the config's target recall. */
export const intervalForStability = (
  stability: number,
  config: EngineConfig
): number => schedulerFor(config).next_interval(stability, 0);

export const addDays = (date: Date, days: number): Date =>
  new Date(date.getTime() + days * DAY_MS);

/**
 * A word's state with its memory recomputed under new weights. A review is
 * brought forward if the new memory says it's due sooner (to `now` at the
 * earliest: it was waiting only from here), never pushed back.
 */
export const withMemory = (
  state: WordState,
  memory: { stability: number; difficulty: number },
  config: EngineConfig,
  now: Date
): WordState => {
  const next = {
    ...state,
    difficulty: memory.difficulty,
    stability: memory.stability,
  };
  if (state.phase !== "review") {
    return next;
  }
  const scheduler = schedulerFor(config);
  // The fuzz draws from the scheduler's seed, which only a review sets: seed
  // it from the word, as ts-fsrs does, or a refit's intervals come out at
  // random (alea falls back to the clock).
  scheduler.seed = `${state.lastReview.getTime()}_${state.reps}_${memory.difficulty * memory.stability}`;
  const days = scheduler.next_interval(memory.stability, 0);
  const due = new Date(
    Math.max(state.lastReview.getTime() + days * DAY_MS, now.getTime())
  );
  return due < state.due ? { ...next, due, scheduledDays: days } : next;
};
