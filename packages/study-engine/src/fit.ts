import {
  CLAMP_PARAMETERS,
  dateDiffInDays,
  default_w,
  FSRSAlgorithm,
  W17_W18_Ceiling,
} from "ts-fsrs";
import type { FSRSState } from "ts-fsrs";

import type { Rating } from "./review";

// Fits FSRS weights to one learner's own reviews, so the schedule matches how
// fast they actually forget (plan step 4). FSRS's defaults are fitted to
// millions of Anki users; a learner who forgets twice as fast sits near 80%
// recall at a 90% target until the weights are theirs.
//
// Pure and small: replays each word's ratings through ts-fsrs's own memory
// model and lowers the log loss of its recall predictions with Adam, on
// finite-difference gradients. Only the weights that shape stability move;
// difficulty and same-day weights keep their defaults. A prior pulls every
// weight toward its default, hardest when there are few reviews.

/** One rated answer on one word. */
export interface FitReview {
  at: Date;
  rating: Rating;
}

export interface FitOptions {
  /** Weights to start from and to pull toward; ts-fsrs's defaults if unset. */
  base?: readonly number[];
  /** Adam steps. */
  steps?: number;
  /** Adam step size, in prior widths. */
  rate?: number;
  /** Prior strength, in reviews' worth of evidence. */
  prior?: number;
}

export interface FitResult {
  weights: number[];
  /** Mean log loss of recall predictions, at the base weights and fitted. */
  lossBefore: number;
  lossAfter: number;
  /** Reviews a day or more after the one before: what the fit scores. */
  reviews: number;
  /** Share of those reviews recalled, and the mean predicted, fitted. */
  actualRecall: number;
  predictedRecall: number;
}

/** Fewer scored reviews than this and the defaults stay. */
export const MIN_FIT_REVIEWS = 400;

/** Weights the fit may move: initial stability, recall and lapse growth, decay. */
const TUNED = [0, 1, 2, 3, 8, 9, 10, 11, 12, 13, 14, 20] as const;
const GRADE: Record<Rating, number> = { again: 1, easy: 4, good: 3, hard: 2 };
const STEP = 0.1;
const EPSILON = 1e-3;
/** Prior strength, in reviews' worth of evidence per unit of scaled change. */
const PRIOR = 3;

interface Replay {
  /** Whole days since the word's previous review; -1 opens a new word. */
  days: Float64Array;
  grades: Uint8Array;
}

const prepare = (histories: Iterable<readonly FitReview[]>): Replay => {
  const days: number[] = [];
  const grades: number[] = [];
  for (const history of histories) {
    let last: Date | null = null;
    for (const review of history) {
      days.push(last ? dateDiffInDays(last, review.at) : -1);
      grades.push(GRADE[review.rating]);
      last = review.at;
    }
  }
  return { days: Float64Array.from(days), grades: Uint8Array.from(grades) };
};

interface Score {
  loss: number;
  n: number;
  recalled: number;
  predicted: number;
}

const clampP = (p: number) => Math.min(1 - 1e-4, Math.max(1e-4, p));

/** Replays every word under `weights`, scoring each review a day or more on. */
const score = (weights: readonly number[], data: Replay): Score => {
  const algorithm = new FSRSAlgorithm({
    enable_short_term: true,
    w: [...weights],
  });
  let state: FSRSState | null = null;
  let loss = 0;
  let n = 0;
  let recalled = 0;
  let predicted = 0;
  for (let index = 0; index < data.days.length; index += 1) {
    const t = data.days[index] ?? -1;
    const grade = data.grades[index] ?? 3;
    if (t < 0) {
      state = null;
    }
    if (state && t >= 1) {
      const p = clampP(algorithm.forgetting_curve(t, state.stability));
      const y = grade > 1 ? 1 : 0;
      loss -= y * Math.log(p) + (1 - y) * Math.log(1 - p);
      n += 1;
      recalled += y;
      predicted += p;
    }
    state = algorithm.next_state(state, Math.max(t, 0), grade);
  }
  return { loss: n > 0 ? loss / n : 0, n, predicted, recalled };
};

/** How far each tuned weight may sensibly move: its prior's width. */
const scaleOf = (value: number) => Math.max(Math.abs(value) * 0.5, 0.05);

export function fitWeights(
  histories: Iterable<readonly FitReview[]>,
  options: FitOptions = {}
): FitResult | null {
  const base = [...(options.base ?? default_w)];
  const data = prepare(histories);
  const before = score(base, data);
  if (before.n < MIN_FIT_REVIEWS) {
    return null;
  }
  const bounds = CLAMP_PARAMETERS(W17_W18_Ceiling, true);
  const scales = TUNED.map((index) => scaleOf(base[index] ?? 0));
  const priorWeight = (options.prior ?? PRIOR) / before.n;
  const rate = options.rate ?? STEP;

  // Search in scaled units: u = (w - base) / scale.
  const toWeights = (u: readonly number[]) => {
    const weights = [...base];
    for (const [k, index] of TUNED.entries()) {
      const [low, high] = bounds[index] ?? [-Infinity, Infinity];
      const value = (base[index] ?? 0) + (u[k] ?? 0) * (scales[k] ?? 1);
      weights[index] = Math.min(
        high ?? Infinity,
        Math.max(low ?? -Infinity, value)
      );
    }
    return weights;
  };
  const objective = (u: readonly number[]) => {
    let prior = 0;
    for (const value of u) {
      prior += value * value;
    }
    return score(toWeights(u), data).loss + priorWeight * prior;
  };

  const u = TUNED.map(() => 0);
  const m = TUNED.map(() => 0);
  const v = TUNED.map(() => 0);
  const steps = options.steps ?? 60;
  for (let step = 1; step <= steps; step += 1) {
    const here = objective(u);
    const gradients = u.map((value, k) => {
      const nudged = [...u];
      nudged[k] = value + EPSILON;
      return (objective(nudged) - here) / EPSILON;
    });
    for (const [k, gradient] of gradients.entries()) {
      m[k] = 0.9 * (m[k] ?? 0) + 0.1 * gradient;
      v[k] = 0.999 * (v[k] ?? 0) + 0.001 * gradient * gradient;
      const mHat = (m[k] ?? 0) / (1 - 0.9 ** step);
      const vHat = (v[k] ?? 0) / (1 - 0.999 ** step);
      u[k] = (u[k] ?? 0) - (rate * mHat) / (Math.sqrt(vHat) + 1e-8);
    }
  }

  const weights = toWeights(u);
  const after = score(weights, data);
  if (after.loss >= before.loss) {
    return null;
  }
  return {
    actualRecall: after.recalled / after.n,
    lossAfter: after.loss,
    lossBefore: before.loss,
    predictedRecall: after.predicted / after.n,
    reviews: after.n,
    weights: weights.map((w) => Math.round(w * 10_000) / 10_000),
  };
}

/** A word's memory replayed from its ratings under `weights`. */
export function replayMemory(
  history: readonly FitReview[],
  weights: readonly number[] | null
): { stability: number; difficulty: number } | null {
  const algorithm = new FSRSAlgorithm({
    enable_short_term: true,
    w: [...(weights ?? default_w)],
  });
  let state: FSRSState | null = null;
  let last: Date | null = null;
  for (const review of history) {
    const t = last ? dateDiffInDays(last, review.at) : 0;
    state = algorithm.next_state(state, t, GRADE[review.rating]);
    last = review.at;
  }
  return state;
}
