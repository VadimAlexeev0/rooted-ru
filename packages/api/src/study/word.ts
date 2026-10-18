import type { Database } from "@rooted-ru/db";
import {
  savedWord,
  studyQueue,
  userWordState,
} from "@rooted-ru/db/schema/study";
import { deriveStage, isLeech } from "@rooted-ru/study-engine";
import type { Stage } from "@rooted-ru/study-engine";
import { and, eq } from "drizzle-orm";

import { pauseOf } from "./pause";
import type { WordPauseView } from "./pause";
import { configFor, defaultProfile, loadProfile, toWordState } from "./state";

export interface WordProgress {
  stage: Stage;
  /** When the word is next due; null for a word not studied yet. */
  due: Date | null;
  /** Waiting in the learner's "Study this word" queue. */
  queued: boolean;
  /** Bookmarked on the Words tab. */
  saved: boolean;
  /** Taken out of rounds by the learner, and why. */
  paused: WordPauseView | null;
  /** Forgotten often enough to offer extra help and pausing. */
  leech: boolean;
  /** Times forgotten after it was learned. */
  lapses: number;
}

/** The learner's stage line for word detail (product spec §7.5). */
export async function wordProgress(
  db: Database,
  userId: string,
  wordId: number,
  now: Date
): Promise<WordProgress> {
  const [[state], [queued], [saved]] = await db.batch([
    db
      .select()
      .from(userWordState)
      .where(
        and(eq(userWordState.userId, userId), eq(userWordState.wordId, wordId))
      )
      .limit(1),
    db
      .select({ wordId: studyQueue.wordId })
      .from(studyQueue)
      .where(and(eq(studyQueue.userId, userId), eq(studyQueue.wordId, wordId)))
      .limit(1),
    db
      .select({ wordId: savedWord.wordId })
      .from(savedWord)
      .where(and(eq(savedWord.userId, userId), eq(savedWord.wordId, wordId)))
      .limit(1),
  ]);
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const config = configFor(profile);
  const wordState = state ? toWordState(state) : null;
  return {
    due: wordState?.due ?? null,
    lapses: wordState?.lapses ?? 0,
    leech: isLeech(wordState, config),
    paused: await pauseOf(db, userId, wordId, now),
    queued: Boolean(queued),
    saved: Boolean(saved),
    stage: deriveStage(wordState, config),
  };
}
