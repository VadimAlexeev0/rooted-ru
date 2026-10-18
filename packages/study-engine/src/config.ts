/**
 * Everything the engine decides is driven by this config. Its `version` is
 * stored on every review so a schedule can always be traced back to the rules
 * that produced it. Bump the version whenever a change alters scheduling.
 */
export interface EngineConfig {
  version: string;
  fsrs: {
    /** Target recall: the probability of remembering a word when it comes due. */
    targetRecall: number;
    maximumIntervalDays: number;
    /** FSRS weights. `null` uses the ts-fsrs defaults until we re-fit our own. */
    weights: readonly number[] | null;
    learningSteps: readonly StepString[];
    relearningSteps: readonly StepString[];
  };
  priorKnowledge: {
    /**
     * Minimum stability, in days, for a word the learner proved they already
     * knew (Intro → "I know this" → Check correct).
     */
    minStabilityDays: number;
  };
  repeat: {
    /** Cards between an Intro ("Learn it") and its follow-up Check. */
    afterIntro: number;
    /** Cards between a miss and the Check that repeats it. */
    afterMiss: number;
  };
  stages: {
    /** Review-state words below this stability are Growing; at or above, Solid. */
    solidFromDays: number;
    /** Review-state words above this stability are Rooted. */
    rootedAboveDays: number;
  };
  session: {
    /** Cards per session for each length setting. */
    lengths: Record<SessionLength, number>;
    /** Extra cards, as a share of the planned length, allowed for in-session repeats. */
    repeatAllowance: number;
    newWordCap: {
      base: number;
      min: number;
      max: number;
      /** Below this recent recall, intake drops to `min`. */
      lowRecall: number;
      /** Above this recent recall, intake rises to `max`. */
      highRecall: number;
    };
    /** Learning-stage words due within this many minutes are included early. */
    learnAheadMinutes: number;
    /** Cards that share a confusable key are kept at least this many cards apart. */
    confusableGap: number;
    /** Used only for the "about N min" estimate. */
    secondsPerCard: number;
    /**
     * A word left due this many days goes to the front, oldest first, so a
     * stable word can't keep losing its place to riskier ones.
     */
    maxWaitDays: number;
  };
  /** A word forgotten this many times is a leech: it gets extra help. */
  leechLapses: number;
  level: {
    /** Logistic slope of P(knows word) against log frequency rank. */
    slope: number;
    /** Learning rate for the first signal; it decays as evidence builds. */
    initialRate: number;
    minRate: number;
    /** How fast the learning rate decays per signal. */
    rateDecay: number;
    /** Frontier ranks seeded from the onboarding answer. */
    startingFrontier: Record<StartingPoint, number>;
    minFrontier: number;
    maxFrontier: number;
    /** Below the frontier, distance counts this many times more when picking new words. */
    belowFrontierPenalty: number;
  };
}

export type StepString = `${number}${"m" | "h" | "d"}`;
export type SessionLength = "short" | "standard" | "long";
export type StartingPoint = "none" | "basics" | "conversational";

export const defaultConfig: EngineConfig = {
  fsrs: {
    learningSteps: ["1m", "10m"],
    maximumIntervalDays: 3650,
    relearningSteps: ["10m"],
    targetRecall: 0.9,
    weights: null,
  },
  leechLapses: 5,
  level: {
    belowFrontierPenalty: 2,
    initialRate: 0.6,
    maxFrontier: 50_000,
    minFrontier: 20,
    minRate: 0.05,
    rateDecay: 0.15,
    slope: 2.5,
    startingFrontier: { basics: 400, conversational: 2500, none: 20 },
  },
  priorKnowledge: { minStabilityDays: 21 },
  repeat: { afterIntro: 4, afterMiss: 3 },
  session: {
    confusableGap: 3,
    learnAheadMinutes: 20,
    lengths: { long: 40, short: 10, standard: 20 },
    maxWaitDays: 3,
    newWordCap: { base: 6, highRecall: 0.92, lowRecall: 0.8, max: 10, min: 2 },
    repeatAllowance: 0.25,
    secondsPerCard: 15,
  },
  stages: { rootedAboveDays: 60, solidFromDays: 7 },
  version: "2026-10-18.1",
};

type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly unknown[]
    ? T[K]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const merge = (base: unknown, patch: unknown): unknown => {
  if (!(isPlainObject(base) && isPlainObject(patch))) {
    return patch === undefined ? base : patch;
  }
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    out[key] = merge(base[key], value);
  }
  return out;
};

/**
 * Builds a config from the defaults plus overrides, e.g. a learner's own
 * target recall. Throws on values the engine can't schedule with.
 */
export const createConfig = (
  overrides: DeepPartial<EngineConfig> = {}
): EngineConfig => {
  const config = merge(defaultConfig, overrides) as EngineConfig;
  const { targetRecall } = config.fsrs;
  if (!(targetRecall > 0 && targetRecall < 1)) {
    throw new RangeError(`targetRecall must be in (0, 1), got ${targetRecall}`);
  }
  const { stages } = config;
  if (stages.solidFromDays > stages.rootedAboveDays) {
    throw new RangeError(
      "stages.solidFromDays must not exceed rootedAboveDays"
    );
  }
  const cap = config.session.newWordCap;
  if (!(cap.min <= cap.base && cap.base <= cap.max)) {
    throw new RangeError("newWordCap must satisfy min <= base <= max");
  }
  return config;
};
