import type { Database } from "@rooted-ru/db";
import {
  account,
  session,
  subscription,
  user,
  verification,
} from "@rooted-ru/db/schema/auth";
import { entitlement } from "@rooted-ru/db/schema/billing";
import { word } from "@rooted-ru/db/schema/content";
import {
  learnerProfile,
  practiceLog,
  reviewLog,
  savedWord,
  studyQueue,
  studySession,
  studySessionCard,
  userWordState,
  wordPause,
  wordReport,
} from "@rooted-ru/db/schema/study";
import { eq, inArray, or } from "drizzle-orm";

import type { AnalyticsEraser, Billing } from "./context";

/**
 * Deletes the learner and, through the foreign keys, everything they own:
 * sessions, accounts, profile, word states, review and practice logs
 * (product spec §7.8, required by Apple). Works for anonymous learners too.
 * A Stripe subscription is cancelled first; if Stripe can't be reached the
 * account stays, so nobody is billed for an account that's gone.
 */
export async function deleteAccount(
  db: Database,
  userId: string,
  billing?: Billing | null,
  analytics?: AnalyticsEraser | null
): Promise<{ deleted: true }> {
  await billing?.cancelStripe(userId);
  const [found] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId));
  await db.batch([
    // Rows that name the learner without a foreign key: Stripe's
    // subscription record, and reset or verification tokens.
    db.delete(subscription).where(eq(subscription.referenceId, userId)),
    db
      .delete(verification)
      .where(
        or(
          eq(verification.value, userId),
          eq(verification.identifier, found?.email ?? userId)
        )
      ),
    db.delete(user).where(eq(user.id, userId)),
  ]);
  try {
    await analytics?.forget(userId);
  } catch (error) {
    // The account is gone either way; PostHog's retention ages the rest out.
    console.error({ analyticsErase: userId, error });
  }
  return { deleted: true };
}

/** Rows that point at a word, so the export can name it. */
const wordIdsOf = (rows: { wordId?: number | null }[]) =>
  rows.flatMap((row) => (typeof row.wordId === "number" ? [row.wordId] : []));

/**
 * "Download my data" (UK GDPR art. 15 and 20): everything Rooted Russian
 * keeps about the learner, as one JSON document. Secrets stay out: no
 * password hash, session tokens or OAuth tokens. Words are named next to
 * their ids so the file reads on its own.
 */
export async function exportLearnerData(db: Database, userId: string) {
  const [
    [profileUser],
    sessions,
    accounts,
    [profile],
    wordStates,
    studySessions,
    cards,
    reviews,
    queue,
    saved,
    practice,
    reports,
    entitlements,
    subscriptions,
    paused,
  ] = await db.batch([
    db
      .select({
        createdAt: user.createdAt,
        email: user.email,
        emailVerified: user.emailVerified,
        id: user.id,
        name: user.name,
      })
      .from(user)
      .where(eq(user.id, userId)),
    db
      .select({
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
      })
      .from(session)
      .where(eq(session.userId, userId)),
    db
      .select({ createdAt: account.createdAt, provider: account.providerId })
      .from(account)
      .where(eq(account.userId, userId)),
    db.select().from(learnerProfile).where(eq(learnerProfile.userId, userId)),
    db.select().from(userWordState).where(eq(userWordState.userId, userId)),
    db.select().from(studySession).where(eq(studySession.userId, userId)),
    db
      .select({ card: studySessionCard })
      .from(studySessionCard)
      .innerJoin(studySession, eq(studySession.id, studySessionCard.sessionId))
      .where(eq(studySession.userId, userId)),
    db.select().from(reviewLog).where(eq(reviewLog.userId, userId)),
    db.select().from(studyQueue).where(eq(studyQueue.userId, userId)),
    db.select().from(savedWord).where(eq(savedWord.userId, userId)),
    db.select().from(practiceLog).where(eq(practiceLog.userId, userId)),
    db.select().from(wordReport).where(eq(wordReport.userId, userId)),
    db.select().from(entitlement).where(eq(entitlement.userId, userId)),
    db
      .select({
        billingInterval: subscription.billingInterval,
        canceledAt: subscription.canceledAt,
        periodEnd: subscription.periodEnd,
        periodStart: subscription.periodStart,
        plan: subscription.plan,
        status: subscription.status,
      })
      .from(subscription)
      .where(eq(subscription.referenceId, userId)),
    db.select().from(wordPause).where(eq(wordPause.userId, userId)),
  ]);
  const sessionCards = cards.map((row) => row.card);
  const ids = [
    ...new Set([
      ...wordIdsOf(wordStates),
      ...wordIdsOf(sessionCards),
      ...wordIdsOf(reviews),
      ...wordIdsOf(queue),
      ...wordIdsOf(saved),
      ...wordIdsOf(reports),
      ...wordIdsOf(paused),
    ]),
  ];
  const words =
    ids.length > 0
      ? await db
          .select({ id: word.id, lemma: word.lemma })
          .from(word)
          .where(inArray(word.id, ids))
      : [];
  return {
    account: profileUser ?? null,
    entitlements,
    exportedAt: new Date().toISOString(),
    learnerProfile: profile ?? null,
    pausedWords: paused,
    practiceLog: practice,
    reviewLog: reviews,
    savedWords: saved,
    signIns: { accounts, sessions },
    studyQueue: queue,
    studySessionCards: sessionCards,
    studySessions,
    subscriptions,
    wordReports: reports,
    wordStates,
    words: Object.fromEntries(words.map((row) => [row.id, row.lemma])),
  };
}
