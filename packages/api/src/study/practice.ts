import type { Database } from "@rooted-ru/db";
import { word } from "@rooted-ru/db/schema/content";
import { practiceLog } from "@rooted-ru/db/schema/study";
import { and, inArray } from "drizzle-orm";

import type { PracticeMode } from "../practice/types";
import { approvedWord } from "./plan";

// Practice logging (product spec §7.10). Results go to practice_log only;
// the scheduler never reads it, so nothing here touches user_word_state.
// Rounds are built in ../practice.

/** Modes logged without a word: the alphabet primer's drill. */
export const LETTER_MODES = ["alphabet"] as const;

export interface PracticeResult {
  wordId: number;
  correct: boolean;
  durationMs?: number;
}

/** Logs a finished round. Words learners can't see are dropped. */
export async function logPractice(
  db: Database,
  userId: string,
  mode: PracticeMode,
  results: readonly PracticeResult[]
): Promise<{ logged: number }> {
  const ids = [...new Set(results.map((result) => result.wordId))];
  if (ids.length === 0) {
    return { logged: 0 };
  }
  const visible = await db
    .select({ id: word.id })
    .from(word)
    .where(and(inArray(word.id, ids), approvedWord));
  const allowed = new Set(visible.map((row) => row.id));
  const rows = results
    .filter((result) => allowed.has(result.wordId))
    .map((result) => ({
      correct: result.correct,
      durationMs: result.durationMs ?? null,
      mode,
      userId,
      wordId: result.wordId,
    }));
  if (rows.length > 0) {
    await db.insert(practiceLog).values(rows);
  }
  return { logged: rows.length };
}

/**
 * A finished alphabet drill (spec §7.1.1), one row per question. It is
 * about letters, not dictionary words, so the rows carry no word.
 */
export async function logAlphabet(
  db: Database,
  userId: string,
  results: readonly { correct: boolean; durationMs?: number }[]
): Promise<{ logged: number }> {
  if (results.length === 0) {
    return { logged: 0 };
  }
  await db.insert(practiceLog).values(
    results.map((result) => ({
      correct: result.correct,
      durationMs: result.durationMs ?? null,
      mode: LETTER_MODES[0],
      userId,
      wordId: null,
    }))
  );
  return { logged: results.length };
}
