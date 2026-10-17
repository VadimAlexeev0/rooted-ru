import type { Database } from "@rooted-ru/db";
import {
  sense,
  sentence,
  sentenceWord,
  word,
  wordForm,
} from "@rooted-ru/db/schema/content";
import { userWordState } from "@rooted-ru/db/schema/study";
import { deriveStage } from "@rooted-ru/study-engine";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { glossOf } from "../gloss";
import { approvedWord, chunks } from "../study/plan";
import {
  configFor,
  defaultProfile,
  loadProfile,
  toWordState,
} from "../study/state";
import type { FormRow } from "./text";
import { shuffled } from "./text";

// The words a round is built around: the learner's studied words, the ones
// they're still learning first, and the ones they slipped on before that.

/** Studied words loaded per round; enough for any mode to find material. */
const POOL_SIZE = 400;

export interface PoolWord {
  id: number;
  slug: string;
  lemma: string;
  pos: string;
  gender: string | null;
  animate: boolean | null;
  aspect: string | null;
  gloss: string | null;
}

export interface Ctx {
  db: Database;
  userId: string;
  random: () => number;
  /** Studied words in the order rounds should prefer them. */
  pool: PoolWord[];
}

/**
 * Approved words that are fine to spring on a learner in a game: none with
 * a vulgar, offensive or derogatory sense. They can still be studied.
 */
const coarse = sql`(${sense.labels} like '%"vulgar"%' or ${sense.labels} like '%"offensive"%' or ${sense.labels} like '%"derogatory"%')`;

export const practiceWord = and(
  approvedWord,
  sql`not exists (select 1 from ${sense} where ${sense.wordId} = ${word.id} and ${coarse})`
);

/** A sentence with none of those words in it. */
export const practiceSentence = sql`not exists (select 1 from ${sentenceWord} inner join ${sense} on ${sense.wordId} = ${sentenceWord.wordId} where ${sentenceWord.sentenceId} = ${sentence.id} and ${coarse})`;

/** Approved words with their learner gloss, keyed by id. */
export async function wordsById(
  db: Database,
  ids: readonly number[]
): Promise<Map<number, PoolWord>> {
  const parts = await Promise.all(
    chunks([...new Set(ids)]).map((part) =>
      db
        .select({
          animate: word.animate,
          aspect: word.aspect,
          gender: word.gender,
          gloss: glossOf(word),
          id: word.id,
          lemma: word.lemma,
          pos: word.pos,
          slug: word.slug,
        })
        .from(word)
        .where(and(inArray(word.id, part), practiceWord))
    )
  );
  return new Map(parts.flat().map((row) => [row.id, row]));
}

/**
 * Studied words, in order: Learning and Growing words the learner has
 * lapsed on, other Learning and Growing words, then Solid and Rooted ones.
 * Each group is shuffled.
 */
export async function loadPool(
  db: Database,
  userId: string,
  random: () => number
): Promise<PoolWord[]> {
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const config = configFor(profile);
  const rows = await db
    .select()
    .from(userWordState)
    .where(eq(userWordState.userId, userId));
  const slipped: number[] = [];
  const young: number[] = [];
  const settled: number[] = [];
  for (const row of rows) {
    const stage = deriveStage(toWordState(row), config);
    if (stage === "learning" || stage === "growing") {
      (row.lapses > 0 ? slipped : young).push(row.wordId);
    } else if (stage !== "new") {
      settled.push(row.wordId);
    }
  }
  const ids = [
    ...shuffled(slipped, random),
    ...shuffled(young, random),
    ...shuffled(settled, random),
  ].slice(0, POOL_SIZE);
  const found = await wordsById(db, ids);
  return ids.flatMap((id) => {
    const row = found.get(id);
    return row ? [row] : [];
  });
}

/** Every form of each word, keyed by word id. */
export async function formsById(
  db: Database,
  ids: readonly number[]
): Promise<Map<number, FormRow[]>> {
  const parts = await Promise.all(
    chunks([...new Set(ids)]).map((part) =>
      db
        .select({
          form: wordForm.form,
          tags: wordForm.tags,
          wordId: wordForm.wordId,
        })
        .from(wordForm)
        .where(inArray(wordForm.wordId, part))
        .orderBy(asc(wordForm.wordId), asc(wordForm.position))
    )
  );
  const out = new Map<number, FormRow[]>();
  for (const row of parts.flat()) {
    out.set(row.wordId, [
      ...(out.get(row.wordId) ?? []),
      { form: row.form, tags: row.tags },
    ]);
  }
  return out;
}
