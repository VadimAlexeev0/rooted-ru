import { ORPCError } from "@orpc/server";
import type { Database } from "@rooted-ru/db";
import { collection, collectionWord, word } from "@rooted-ru/db/schema/content";
import { userWordState } from "@rooted-ru/db/schema/study";
import { and, asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { wordCefr } from "../ai/applied";
import { CEFR_LEVELS } from "../ai/prompt";
import { requirePremium } from "../billing/entitlement";
import { glossOf } from "../gloss";
import { protectedProcedure, readProcedure } from "../index";
import { queueCollection, withMarks } from "../study/library";

// Explore sets. Only approved sets and approved words are listed. Starter
// sets are free; the rest are Rooted Premium once it is enforced.

/**
 * Every approved set, with the first headword to show on its tile and how
 * many of its words this learner has started.
 */
export async function listCollections(db: Database, userId: string) {
  return await db
    .select({
      description: collection.description,
      headword: sql<string | null>`(
        SELECT w.lemma FROM ${collectionWord} cw
        JOIN ${word} w ON w.id = cw.word_id AND w.review = 'approved'
        WHERE cw.collection_id = ${collection.id}
        ORDER BY cw.position LIMIT 1
      )`,
      id: collection.id,
      kind: collection.kind,
      slug: collection.slug,
      started: sql<number>`count(${userWordState.wordId})`,
      starter: collection.starter,
      title: collection.title,
      wordCount: count(word.id),
    })
    .from(collection)
    .leftJoin(collectionWord, eq(collectionWord.collectionId, collection.id))
    .leftJoin(
      word,
      and(eq(word.id, collectionWord.wordId), eq(word.review, "approved"))
    )
    .leftJoin(
      userWordState,
      and(eq(userWordState.wordId, word.id), eq(userWordState.userId, userId))
    )
    .where(eq(collection.review, "approved"))
    .groupBy(collection.id)
    .orderBy(asc(collection.position), asc(collection.id));
}

export async function getCollection(db: Database, slug: string) {
  const [found] = await db
    .select({
      description: collection.description,
      id: collection.id,
      kind: collection.kind,
      slug: collection.slug,
      starter: collection.starter,
      title: collection.title,
    })
    .from(collection)
    .where(and(eq(collection.slug, slug), eq(collection.review, "approved")))
    .limit(1);
  if (!found) {
    return null;
  }
  const words = await db
    .select({
      cefr: wordCefr(sql`${word}.id`),
      gloss: glossOf(word),
      id: word.id,
      lemma: word.lemma,
      pos: word.pos,
      slug: word.slug,
    })
    .from(collectionWord)
    .innerJoin(
      word,
      and(eq(word.id, collectionWord.wordId), eq(word.review, "approved"))
    )
    .where(eq(collectionWord.collectionId, found.id))
    .orderBy(asc(collectionWord.position));
  return { ...found, words };
}

export const collectionsRouter = {
  get: readProcedure
    .input(z.object({ slug: z.string().min(1).max(100) }))
    .handler(async ({ context, input }) => {
      const found = await getCollection(context.db, input.slug);
      if (!found) {
        throw new ORPCError("NOT_FOUND");
      }
      if (!found.starter) {
        await requirePremium(context, context.session.user.id, new Date());
      }
      const words = await withMarks(
        context.db,
        context.session.user.id,
        found.words
      );
      return { ...found, words };
    }),
  list: readProcedure.handler(({ context }) =>
    listCollections(context.db, context.session.user.id)
  ),
  /** "Add set to study": queue its unseen words, in order. */
  study: protectedProcedure
    .input(
      z.object({
        /** Only words at these levels (the set page's level filter). */
        levels: z.array(z.enum(CEFR_LEVELS)).min(1).max(6).optional(),
        slug: z.string().min(1).max(100),
      })
    )
    .handler(async ({ context, input }) => {
      const userId = context.session.user.id;
      const [found] = await context.db
        .select({ starter: collection.starter })
        .from(collection)
        .where(eq(collection.slug, input.slug))
        .limit(1);
      if (found && !found.starter) {
        await requirePremium(context, userId, new Date());
      }
      return queueCollection(context.db, userId, input.slug, input.levels);
    }),
};
