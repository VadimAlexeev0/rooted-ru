import type { Database } from "@rooted-ru/db";
import { learnerProfile } from "@rooted-ru/db/schema/study";
import type {
  StoredWordState,
  userWordState,
} from "@rooted-ru/db/schema/study";
import { createConfig, initialLevelEstimate } from "@rooted-ru/study-engine";
import type {
  EngineConfig,
  LevelEstimate,
  WordState,
} from "@rooted-ru/study-engine";
import { eq } from "drizzle-orm";

export type ProfileRow = typeof learnerProfile.$inferSelect;
export type StateRow = typeof userWordState.$inferSelect;

/** Settings for a learner who hasn't started a session yet. */
export const defaultProfile = (userId: string): ProfileRow => ({
  autoplay: true,
  commitDays: null,
  committedOn: null,
  createdAt: new Date(0),
  cyrillic: null,
  dailyGoal: 1,
  emailReminders: false,
  fsrsFittedAt: null,
  fsrsReviews: null,
  fsrsTuned: true,
  fsrsWeights: null,
  levelSignals: 0,
  levelTheta: null,
  listenCards: false,
  motivation: null,
  onboardedAt: null,
  remindedOn: null,
  reminderHour: 18,
  sessionLength: "standard",
  startingPoint: null,
  targetRecall: 0.9,
  timeZone: "UTC",
  typeAnswers: false,
  updatedAt: new Date(0),
  userId,
});

export async function loadProfile(
  db: Database,
  userId: string
): Promise<ProfileRow | null> {
  const [row] = await db
    .select()
    .from(learnerProfile)
    .where(eq(learnerProfile.userId, userId))
    .limit(1);
  return row ?? null;
}

const configs = new Map<string, EngineConfig>();
/** Configs kept per isolate; fitted weights make one per tuned learner. */
const MAX_CONFIGS = 500;

/** The weights a learner's rounds use: their fitted ones, if switched on. */
export const weightsOf = (profile: ProfileRow): number[] | null =>
  profile.fsrsTuned && profile.fsrsWeights?.length ? profile.fsrsWeights : null;

/**
 * The engine config for a learner: the defaults plus their target recall
 * and, once fitted and switched on, their own FSRS weights.
 */
export function configFor(profile: ProfileRow): EngineConfig {
  const weights = weightsOf(profile);
  const key = `${profile.targetRecall}|${weights?.join(",") ?? ""}`;
  let config = configs.get(key);
  if (!config) {
    config = createConfig({
      fsrs: { targetRecall: profile.targetRecall, weights },
    });
    if (configs.size >= MAX_CONFIGS) {
      const oldest = configs.keys().next().value;
      if (oldest !== undefined) {
        configs.delete(oldest);
      }
    }
    configs.set(key, config);
  }
  return config;
}

/** The stored level estimate, else one seeded from onboarding, else none. */
export function levelOf(
  profile: ProfileRow,
  config: EngineConfig
): LevelEstimate | null {
  if (profile.levelTheta !== null) {
    return { signals: profile.levelSignals, theta: profile.levelTheta };
  }
  if (profile.startingPoint) {
    return initialLevelEstimate(profile.startingPoint, config);
  }
  return null;
}

export const toWordState = (row: StateRow): WordState => ({
  difficulty: row.difficulty,
  due: row.due,
  lapses: row.lapses,
  lastReview: row.lastReview,
  learningStep: row.learningStep,
  phase: row.phase,
  reps: row.reps,
  scheduledDays: row.scheduledDays,
  stability: row.stability,
});

export const storeWordState = (state: WordState): StoredWordState => ({
  ...state,
  due: state.due.toISOString(),
  lastReview: state.lastReview.toISOString(),
});

export const loadWordState = (stored: StoredWordState): WordState => ({
  ...stored,
  due: new Date(stored.due),
  lastReview: new Date(stored.lastReview),
});

/** The user_word_state columns a WordState sets. */
export const stateColumns = (state: WordState) => ({
  difficulty: state.difficulty,
  due: state.due,
  lapses: state.lapses,
  lastReview: state.lastReview,
  learningStep: state.learningStep,
  phase: state.phase,
  reps: state.reps,
  scheduledDays: state.scheduledDays,
  stability: state.stability,
});
