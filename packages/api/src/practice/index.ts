import type { Database } from "@rooted-ru/db";
import { wordEnrichment } from "@rooted-ru/db/schema/ai";
import { word, wordRelation, wordRoot } from "@rooted-ru/db/schema/content";
import { userWordState } from "@rooted-ru/db/schema/study";
import { and, eq, sql } from "drizzle-orm";

import { aspectRound } from "./aspect";
import { caseRound } from "./case";
import { confusableRound } from "./confusable";
import { genderRound } from "./gender";
import { matchRound, rootsRound } from "./match";
import { phraseRound } from "./phrase";
import type { Ctx } from "./pool";
import { loadPool } from "./pool";
import { stressRound } from "./stress";
import { PRACTICE_MODES } from "./types";
import type { PracticeMode, PracticeRound } from "./types";

// Practice modes (docs/practice-modes.md). One entry per mode: pruning a
// mode means deleting its entry and its generator.

export { PRACTICE_MODES } from "./types";
export type * from "./types";

const ROUNDS: Record<PracticeMode, (ctx: Ctx) => Promise<PracticeRound>> = {
  aspect: aspectRound,
  case: caseRound,
  confusable: confusableRound,
  gender: genderRound,
  match: matchRound,
  phrase: phraseRound,
  roots: rootsRound,
  stress: stressRound,
};

/** One round of a mode, built around the learner's studied words. */
export async function practiceRound(
  db: Database,
  userId: string,
  mode: PracticeMode,
  random: () => number = Math.random
): Promise<PracticeRound> {
  const pool = await loadPool(db, userId, random);
  return ROUNDS[mode]({ db, pool, random, userId });
}

/** The least material each mode needs before the hub offers it. */
const NEEDS: Record<PracticeMode, (counts: Counts) => boolean> = {
  aspect: (c) => c.aspectPairs >= 1,
  case: (c) => c.government >= 1,
  confusable: (c) => c.confusables >= 1,
  gender: (c) => c.nouns >= 5,
  match: (c) => c.studied >= 3,
  phrase: (c) => c.collocations >= 1 && c.studied >= 8,
  roots: (c) => c.rooted >= 1,
  stress: (c) => c.studied >= 3,
};

interface Counts {
  studied: number;
  nouns: number;
  government: number;
  collocations: number;
  confusables: number;
  aspectPairs: number;
  rooted: number;
}

const count = (expression: ReturnType<typeof sql>) =>
  sql<number>`coalesce(sum(${expression}), 0)`.mapWith(Number);

/**
 * Each mode and whether the learner has studied enough for a round. Counts
 * are cheap sums over their studied words; a round can still come back
 * thin, and the mode screen says so.
 */
export async function practiceModes(
  db: Database,
  userId: string
): Promise<{ mode: PracticeMode; available: boolean }[]> {
  const [counts] = await db
    .select({
      aspectPairs: count(
        sql`exists (select 1 from ${wordRelation} r where r.word_id = ${word.id} and r.kind = 'aspect_partner')`
      ),
      collocations: count(
        sql`coalesce(json_array_length(${wordEnrichment.collocations}), 0) > 0`
      ),
      confusables: count(
        sql`coalesce(json_array_length(${wordEnrichment.confusables}), 0) > 0`
      ),
      government: count(
        sql`coalesce(json_array_length(${wordEnrichment.government}), 0) > 0`
      ),
      nouns: count(
        sql`${word.pos} = 'noun' and ${word.gender} in ('masculine', 'feminine', 'neuter')`
      ),
      rooted: count(
        sql`exists (select 1 from ${wordRoot} wr where wr.word_id = ${word.id} and wr.review = 'approved')`
      ),
      studied: sql<number>`count(*)`.mapWith(Number),
    })
    .from(userWordState)
    .innerJoin(word, eq(word.id, userWordState.wordId))
    .leftJoin(
      wordEnrichment,
      and(eq(wordEnrichment.wordId, word.id), eq(wordEnrichment.current, true))
    )
    .where(
      and(
        eq(userWordState.userId, userId),
        eq(word.review, "approved"),
        sql`${userWordState.reps} > 0`
      )
    );
  return PRACTICE_MODES.map((mode) => ({
    available: counts ? NEEDS[mode](counts) : false,
    mode,
  }));
}
