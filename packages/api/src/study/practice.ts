import type { Database } from "@rooted-ru/db";
import { word } from "@rooted-ru/db/schema/content";
import { practiceLog, userWordState } from "@rooted-ru/db/schema/study";
import { deriveStage } from "@rooted-ru/study-engine";
import { and, eq, inArray } from "drizzle-orm";

import { glossOf } from "../gloss";
import { approvedWord, chunks } from "./plan";
import { configFor, defaultProfile, loadProfile, toWordState } from "./state";

// Practice (product spec §7.10). Match pairs a few studied words with their
// meanings. Results go to practice_log only; the scheduler never reads it,
// so nothing here touches user_word_state.

export const PRACTICE_MODES = ["match"] as const;
/** Modes logged without a word: the alphabet primer's drill. */
export const LETTER_MODES = ["alphabet"] as const;
export type PracticeMode = (typeof PRACTICE_MODES)[number];

/** Pairs per Match round. */
export const MATCH_SIZE = 5;
/** Fewer studied words than this and there's no round to play. */
export const MATCH_MIN = 3;
/** Candidates fetched per round; extra ones cover duplicate glosses. */
const CANDIDATES = MATCH_SIZE * 4;

export interface MatchWord {
  id: number;
  lemma: string;
  gloss: string;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [out[index], out[other]] = [out[other] as T, out[index] as T];
  }
  return out;
}

/**
 * One Match round: Learning and Growing words first, topped up with Solid
 * and Rooted ones, each with a distinct meaning. Empty when the learner has
 * studied too few words to make a round.
 */
export async function matchRound(
  db: Database,
  userId: string,
  random: () => number = Math.random
): Promise<{ words: MatchWord[] }> {
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const config = configFor(profile);
  const rows = await db
    .select()
    .from(userWordState)
    .where(eq(userWordState.userId, userId));
  const young: number[] = [];
  const settled: number[] = [];
  for (const row of rows) {
    const stage = deriveStage(toWordState(row), config);
    if (stage === "learning" || stage === "growing") {
      young.push(row.wordId);
    } else if (stage !== "new") {
      settled.push(row.wordId);
    }
  }
  const ids = [...shuffled(young, random), ...shuffled(settled, random)].slice(
    0,
    CANDIDATES
  );
  const parts = await Promise.all(
    chunks(ids).map((part) =>
      db
        .select({ gloss: glossOf(word), id: word.id, lemma: word.lemma })
        .from(word)
        .where(and(inArray(word.id, part), approvedWord))
    )
  );
  const byId = new Map(parts.flat().map((found) => [found.id, found]));
  const words: MatchWord[] = [];
  const glosses = new Set<string>();
  for (const id of ids) {
    const found = byId.get(id);
    const key = found?.gloss?.trim().toLowerCase();
    if (!found?.gloss || !key || glosses.has(key)) {
      continue;
    }
    glosses.add(key);
    words.push({ gloss: found.gloss, id: found.id, lemma: found.lemma });
    if (words.length === MATCH_SIZE) {
      break;
    }
  }
  return { words: words.length >= MATCH_MIN ? words : [] };
}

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
