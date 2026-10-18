import { MOTIVATION } from "@rooted-ru/content";
import type { Motivation } from "@rooted-ru/content";
import type { Database } from "@rooted-ru/db";
import { collection, collectionWord, word } from "@rooted-ru/db/schema/content";
import {
  learnerProfile,
  studyQueue,
  userWordState,
} from "@rooted-ru/db/schema/study";
import type { CYRILLIC_LEVELS } from "@rooted-ru/db/schema/study";
import { frontierRank } from "@rooted-ru/study-engine";
import type { SessionLength, StartingPoint } from "@rooted-ru/study-engine";
import { and, asc, eq, max, sql } from "drizzle-orm";

import { approvedWord } from "./plan";
import { configFor, defaultProfile, levelOf, loadProfile } from "./state";
import { applyWeights } from "./tune";

// The learner's onboarding answers and study settings (product spec §7.1,
// §7.8). The profile row is created by whichever comes first: onboarding,
// a settings change or the first session.

export type Cyrillic = (typeof CYRILLIC_LEVELS)[number];

/** Starter words queued from that set: enough to colour the first rounds. */
const STARTER_WORDS = 5;

export interface ProfileView {
  /** False until onboarding is finished or skipped. */
  onboarded: boolean;
  cyrillic: Cyrillic | null;
  startingPoint: StartingPoint | null;
  motivation: Motivation | null;
  /** The onboarding pledge: "Commit to 7 days" from `startedOn`. */
  commitment: { days: number; startedOn: string } | null;
  dailyGoal: number;
  sessionLength: SessionLength;
  targetRecall: number;
  /** Optional card types and audio (spec §4.2, §4.6). */
  typeAnswers: boolean;
  listenCards: boolean;
  autoplay: boolean;
  /** "You know roughly the top 1,500 words"; null before any signal. */
  level: { frontier: number; signals: number } | null;
  /**
   * The schedule tuned to the learner's memory: `on` is their switch,
   * `reviews` and `fittedAt` describe the fit, null until there is one.
   */
  tuning: { on: boolean; reviews: number | null; fittedAt: Date | null };
  /** The opt-in daily email: on, and the local hour it goes out. */
  reminders: { email: boolean; hour: number };
}

export interface Settings {
  cyrillic?: Cyrillic;
  dailyGoal?: number;
  sessionLength?: SessionLength;
  targetRecall?: number;
  timeZone?: string;
  typeAnswers?: boolean;
  listenCards?: boolean;
  autoplay?: boolean;
  /** Schedule with weights fitted to the learner's own reviews. */
  fsrsTuned?: boolean;
  emailReminders?: boolean;
  reminderHour?: number;
}

export async function getProfile(
  db: Database,
  userId: string
): Promise<ProfileView> {
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const level = levelOf(profile, configFor(profile));
  return {
    autoplay: profile.autoplay,
    commitment:
      profile.commitDays && profile.committedOn
        ? { days: profile.commitDays, startedOn: profile.committedOn }
        : null,
    cyrillic: profile.cyrillic,
    dailyGoal: profile.dailyGoal,
    level: level
      ? { frontier: frontierRank(level), signals: level.signals }
      : null,
    listenCards: profile.listenCards,
    motivation: profile.motivation,
    onboarded: profile.onboardedAt !== null,
    reminders: { email: profile.emailReminders, hour: profile.reminderHour },
    sessionLength: profile.sessionLength,
    startingPoint: profile.startingPoint,
    targetRecall: profile.targetRecall,
    tuning: {
      fittedAt: profile.fsrsWeights ? profile.fsrsFittedAt : null,
      on: profile.fsrsTuned,
      reviews: profile.fsrsWeights ? profile.fsrsReviews : null,
    },
    typeAnswers: profile.typeAnswers,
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
 * Queues the most common unstudied words of the motivation's starter set,
 * so the first rounds feel like theirs. Level-based new words follow.
 */
async function queueStarterWords(
  db: Database,
  userId: string,
  motivation: Motivation
) {
  const unstudied = sql`not exists (select 1 from ${userWordState} s where s.user_id = ${userId} and s.word_id = ${word.id})`;
  const [picks, [last]] = await db.batch([
    db
      .select({ wordId: word.id })
      .from(collectionWord)
      .innerJoin(
        collection,
        and(
          eq(collection.id, collectionWord.collectionId),
          eq(collection.slug, MOTIVATION[motivation].starterSet),
          eq(collection.review, "approved")
        )
      )
      .innerJoin(word, and(eq(word.id, collectionWord.wordId), approvedWord))
      .where(unstudied)
      .orderBy(asc(word.frequencyRank))
      .limit(STARTER_WORDS),
    db
      .select({ position: max(studyQueue.position) })
      .from(studyQueue)
      .where(eq(studyQueue.userId, userId)),
  ]);
  if (picks.length === 0) {
    return;
  }
  const start = (last?.position ?? 0) + 1;
  await db
    .insert(studyQueue)
    .values(
      picks.map((pick, index) => ({
        position: start + index,
        userId,
        wordId: pick.wordId,
      }))
    )
    .onConflictDoNothing();
}

/**
 * Onboarding answers (§7.1). The starting point only seeds the level
 * estimate, so it never overwrites an estimate that answers have moved.
 * A pledge starts on the learner's local `today`.
 */
export async function onboard(
  db: Database,
  userId: string,
  input: {
    cyrillic: Cyrillic;
    startingPoint: StartingPoint;
    dailyGoal: number;
    timeZone: string;
    motivation?: Motivation;
    commitDays?: number;
    emailReminders?: boolean;
    reminderHour?: number;
  },
  now: Date,
  today: string
): Promise<ProfileView> {
  const { commitDays, motivation, ...answers } = input;
  const existing = await loadProfile(db, userId);
  await upsert(db, userId, {
    ...answers,
    ...(commitDays ? { commitDays, committedOn: today } : {}),
    ...(motivation ? { motivation } : {}),
    onboardedAt: now,
  });
  if (motivation && !existing?.onboardedAt) {
    await queueStarterWords(db, userId, motivation);
  }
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
  if (settings.fsrsTuned !== undefined) {
    // Switching tuning on or off recomputes every word under the new weights.
    await applyWeights(db, userId, new Date());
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
