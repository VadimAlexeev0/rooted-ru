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
  levelSignals: 0,
  levelTheta: null,
  listenCards: false,
  motivation: null,
  onboardedAt: null,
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

const configs = new Map<number, EngineConfig>();

/** The engine config for a learner: the defaults plus their target recall. */
export function configFor(profile: ProfileRow): EngineConfig {
  let config = configs.get(profile.targetRecall);
  if (!config) {
    config = createConfig({ fsrs: { targetRecall: profile.targetRecall } });
    configs.set(profile.targetRecall, config);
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
