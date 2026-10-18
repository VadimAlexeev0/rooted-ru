import type { Database } from "@rooted-ru/db";
import { word } from "@rooted-ru/db/schema/content";
import type { WORD_PAUSE_REASONS } from "@rooted-ru/db/schema/study";
import {
  studySession,
  studySessionCard,
  wordPause,
} from "@rooted-ru/db/schema/study";
import { and, eq, isNull, sql } from "drizzle-orm";

import { notFound } from "./errors";
import { approvedWord } from "./plan";
import { defaultProfile, loadProfile } from "./state";
import { endOfLocalDay } from "./time";

// Taking a word out of the learner's rounds (product: learner controls).
// Pausing never touches the word's memory state, so resuming it picks up
// exactly where it was.

export type PauseReason = (typeof WORD_PAUSE_REASONS)[number];

export interface WordPauseView {
  reason: PauseReason;
  /** When a "today" pause ends; null until the learner resumes it. */
  until: Date | null;
}

export interface PauseInput {
  wordId: number;
  reason: PauseReason;
  /** The round the learner paused it from; its open cards for the word go. */
  sessionId?: string;
}

export async function pauseWord(
  db: Database,
  userId: string,
  input: PauseInput,
  now: Date
): Promise<WordPauseView> {
  const [found] = await db
    .select({ id: word.id })
    .from(word)
    .where(and(eq(word.id, input.wordId), approvedWord))
    .limit(1);
  if (!found) {
    throw notFound();
  }
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const until =
    input.reason === "today" ? endOfLocalDay(now, profile.timeZone) : null;
  const save = db
    .insert(wordPause)
    .values({
      createdAt: now,
      reason: input.reason,
      until,
      userId,
      wordId: input.wordId,
    })
    .onConflictDoUpdate({
      set: { createdAt: now, reason: input.reason, until },
      target: [wordPause.userId, wordPause.wordId],
    });
  const { sessionId } = input;
  if (!sessionId) {
    await save;
    return { reason: input.reason, until };
  }
  const own = sql`exists (select 1 from ${studySession} s where s.id = ${sessionId} and s.user_id = ${userId} and s.status = 'active')`;
  await db.batch([
    save,
    // The rest of this round's cards for the word are dropped, unrated.
    db
      .update(studySessionCard)
      .set({ answeredAt: now })
      .where(
        and(
          eq(studySessionCard.sessionId, sessionId),
          eq(studySessionCard.wordId, input.wordId),
          isNull(studySessionCard.answeredAt),
          own
        )
      ),
    // A round left with nothing to answer is done.
    db
      .update(studySession)
      .set({ completedAt: now, status: "completed" })
      .where(
        and(
          eq(studySession.id, sessionId),
          eq(studySession.userId, userId),
          eq(studySession.status, "active"),
          sql`not exists (select 1 from ${studySessionCard} c where c.session_id = ${sessionId} and c.answered_at is null)`
        )
      ),
  ]);
  return { reason: input.reason, until };
}

export async function unpauseWord(
  db: Database,
  userId: string,
  wordId: number
): Promise<void> {
  await db
    .delete(wordPause)
    .where(and(eq(wordPause.userId, userId), eq(wordPause.wordId, wordId)));
}

/** The learner's pause on a word, if one is in force at `now`. */
export async function pauseOf(
  db: Database,
  userId: string,
  wordId: number,
  now: Date
): Promise<WordPauseView | null> {
  const [row] = await db
    .select({ reason: wordPause.reason, until: wordPause.until })
    .from(wordPause)
    .where(and(eq(wordPause.userId, userId), eq(wordPause.wordId, wordId)))
    .limit(1);
  if (!row || (row.until && row.until <= now)) {
    return null;
  }
  return row;
}
