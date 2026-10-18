import type { Database } from "@rooted-ru/db";
import { root, word, wordRoot } from "@rooted-ru/db/schema/content";
import type { ReviewState } from "@rooted-ru/db/schema/content";
import { and, asc, countDistinct, eq, inArray, min } from "drizzle-orm";

import { glossOf } from "../gloss";

// Root links, reviewed a root at a time (plan step 7): learners see a
// word's root family, so each word–root link is checked before it shows.

/**
 * Roots with links in one review state, most common words first, each with
 * those links. A root's family is judged together: one wrong member often
 * means the source grouped two roots.
 */
export async function listRootLinks(
  db: Database,
  filter: { review: ReviewState; page: number; pageSize: number }
) {
  const inState = eq(wordRoot.review, filter.review);
  const [roots, totals] = await db.batch([
    db
      .select({
        alternants: root.alternants,
        gloss: root.gloss,
        id: root.id,
        root: root.root,
        topRank: min(word.frequencyRank),
      })
      .from(wordRoot)
      .innerJoin(root, eq(root.id, wordRoot.rootId))
      .innerJoin(word, eq(word.id, wordRoot.wordId))
      .where(inState)
      .groupBy(root.id)
      .orderBy(asc(min(word.frequencyRank)), asc(root.id))
      .limit(filter.pageSize)
      .offset(filter.page * filter.pageSize),
    db
      .select({ total: countDistinct(wordRoot.rootId) })
      .from(wordRoot)
      .where(inState),
  ]);
  const ids = roots.map((row) => row.id);
  const links =
    ids.length === 0
      ? []
      : await db
          .select({
            gloss: glossOf(word),
            lemma: word.lemma,
            rootId: wordRoot.rootId,
            slug: word.slug,
            wordId: word.id,
            wordReview: word.review,
          })
          .from(wordRoot)
          .innerJoin(word, eq(word.id, wordRoot.wordId))
          .where(and(inState, inArray(wordRoot.rootId, ids)))
          .orderBy(asc(word.frequencyRank), asc(word.id));
  return {
    items: roots.map(({ topRank: _rank, ...row }) => ({
      ...row,
      words: links.filter((link) => link.rootId === row.id),
    })),
    total: totals[0]?.total ?? 0,
  };
}

/** Approves or rejects every link of a root that's still in `from`. */
export async function setRootReview(
  db: Database,
  rootId: number,
  review: ReviewState,
  from: ReviewState
): Promise<number> {
  const result = await db
    .update(wordRoot)
    .set({ review })
    .where(and(eq(wordRoot.rootId, rootId), eq(wordRoot.review, from)));
  return result.meta.changes;
}
