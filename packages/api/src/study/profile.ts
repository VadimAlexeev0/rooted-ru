import type { Database } from "@rooted-ru/db";
import { learnerProfile } from "@rooted-ru/db/schema/study";
import type { CYRILLIC_LEVELS } from "@rooted-ru/db/schema/study";
import { frontierRank } from "@rooted-ru/study-engine";
import type { SessionLength, StartingPoint } from "@rooted-ru/study-engine";
import { eq } from "drizzle-orm";

import { configFor, defaultProfile, levelOf, loadProfile } from "./state";

// The learner's onboarding answers and study settings (product spec §7.1,
// §7.8). The profile row is created by whichever comes first: onboarding,
// a settings change or the first session.

export type Cyrillic = (typeof CYRILLIC_LEVELS)[number];

export interface ProfileView {
  /** False until onboarding is finished or skipped. */
  onboarded: boolean;
  cyrillic: Cyrillic | null;
  startingPoint: StartingPoint | null;
  dailyGoal: number;
  sessionLength: SessionLength;
  targetRecall: number;
  /** "You know roughly the top 1,500 words"; null before any signal. */
  level: { frontier: number; signals: number } | null;
}

export interface Settings {
  cyrillic?: Cyrillic;
  dailyGoal?: number;
  sessionLength?: SessionLength;
  targetRecall?: number;
  timeZone?: string;
}

export async function getProfile(
  db: Database,
  userId: string
): Promise<ProfileView> {
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const level = levelOf(profile, configFor(profile));
  return {
    cyrillic: profile.cyrillic,
    dailyGoal: profile.dailyGoal,
    level: level
      ? { frontier: frontierRank(level), signals: level.signals }
      : null,
    onboarded: profile.onboardedAt !== null,
    sessionLength: profile.sessionLength,
    startingPoint: profile.startingPoint,
    targetRecall: profile.targetRecall,
  };
}

/** Writes settings, creating the profile row if this is the first write. */
async function upsert(
  db: Database,
  userId: string,
  values: Partial<typeof learnerProfile.$inferInsert>
) {
  await db
    .insert(learnerProfile)
    .values({ ...values, userId })
    .onConflictDoUpdate({ set: values, target: learnerProfile.userId });
}

/**
 * Onboarding answers (§7.1). The starting point only seeds the level
 * estimate, so it never overwrites an estimate that answers have moved.
 */
export async function onboard(
  db: Database,
  userId: string,
  input: {
    cyrillic: Cyrillic;
    startingPoint: StartingPoint;
    dailyGoal: number;
    timeZone: string;
  },
  now: Date
): Promise<ProfileView> {
  await upsert(db, userId, { ...input, onboardedAt: now });
  return getProfile(db, userId);
}

/** Skipping onboarding keeps the defaults and stops asking. */
export async function skipOnboarding(
  db: Database,
  userId: string,
  timeZone: string,
  now: Date
): Promise<ProfileView> {
  const existing = await loadProfile(db, userId);
  if (existing?.onboardedAt) {
    return getProfile(db, userId);
  }
  await upsert(db, userId, { onboardedAt: now, timeZone });
  return getProfile(db, userId);
}

export async function updateSettings(
  db: Database,
  userId: string,
  settings: Settings
): Promise<ProfileView> {
  if (Object.keys(settings).length > 0) {
    await upsert(db, userId, settings);
  }
  return getProfile(db, userId);
}

/** Forgets what answers taught the level estimate (§5.3). */
export async function resetLevel(
  db: Database,
  userId: string
): Promise<ProfileView> {
  await db
    .update(learnerProfile)
    .set({ levelSignals: 0, levelTheta: null })
    .where(eq(learnerProfile.userId, userId));
  return getProfile(db, userId);
}
