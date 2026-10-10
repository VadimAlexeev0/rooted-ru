import type { EngineConfig, StartingPoint } from "./config";
import type { WordState } from "./fsrs";
import type { Answer } from "./review";

/**
 * Adaptive estimate of how far down the frequency list the learner knows
 * words (product spec §5.3). Item-response style: the chance the learner knows
 * a word of rank r is logistic in (theta - ln r), so `theta` is the log of the
 * rank they know with even odds.
 */
export interface LevelEstimate {
  theta: number;
  /** Number of signals folded in so far; the update rate decays with it. */
  signals: number;
}

/**
 * One piece of evidence from a new word. From an Intro: "Learn it" → known
 * false; "I know this" then a correct Check → known true; "I know this" then
 * a wrong Check → known false.
 */
export interface LevelSignal {
  frequencyRank: number;
  known: boolean;
}

const clampTheta = (theta: number, config: EngineConfig): number =>
  Math.min(
    Math.log(config.level.maxFrontier),
    Math.max(Math.log(config.level.minFrontier), theta)
  );

/** Seeds the estimate from the onboarding question "How much Russian do you know?". */
export const initialLevelEstimate = (
  startingPoint: StartingPoint,
  config: EngineConfig
): LevelEstimate => ({
  signals: 0,
  theta: clampTheta(
    Math.log(config.level.startingFrontier[startingPoint]),
    config
  ),
});

/** Probability the learner already knows a word of this frequency rank. */
export const knowProbability = (
  estimate: LevelEstimate,
  frequencyRank: number,
  config: EngineConfig
): number =>
  1 /
  (1 +
    Math.exp(
      -config.level.slope *
        (estimate.theta - Math.log(Math.max(1, frequencyRank)))
    ));

/**
 * The level signal an answer carries, if any. Only words with no state count:
 * "Learn it" on an Intro says the word is unknown, and the Check after
 * "I know this" says whether the claim held.
 */
export const levelSignalFor = (
  before: WordState | null,
  answer: Answer,
  frequencyRank: number
): LevelSignal | null => {
  if (before !== null) {
    return null;
  }
  if (answer.prompt === "intro" && answer.choice === "learn") {
    return { frequencyRank, known: false };
  }
  if (answer.prompt === "check" && answer.claimedKnown) {
    return { frequencyRank, known: answer.correct };
  }
  return null;
};

/** One stochastic-gradient step on the logistic model, with a decaying rate. */
export const updateLevelEstimate = (
  estimate: LevelEstimate | null,
  signal: LevelSignal,
  config: EngineConfig
): LevelEstimate => {
  const current = estimate ?? initialLevelEstimate("none", config);
  const { initialRate, minRate, rateDecay, slope } = config.level;
  const rate = Math.max(
    minRate,
    initialRate / (1 + rateDecay * current.signals)
  );
  const p = knowProbability(current, signal.frequencyRank, config);
  const observed = signal.known ? 1 : 0;
  return {
    signals: current.signals + 1,
    theta: clampTheta(current.theta + rate * slope * (observed - p), config),
  };
};

/**
 * The rank the learner knows with even odds, e.g. "You know roughly the top
 * 1,500 words". Rounding for display is the client's job.
 */
export const frontierRank = (estimate: LevelEstimate): number =>
  Math.round(Math.exp(estimate.theta));
