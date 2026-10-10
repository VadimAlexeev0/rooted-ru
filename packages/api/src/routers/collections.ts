import { ORPCError } from "@orpc/server";
import type { Database } from "@rooted-ru/db";
import {
  collection,
  collectionWord,
  sense,
  word,
} from "@rooted-ru/db/schema/content";
import { and, asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure } from "../index";

// Explore sets. Only approved sets and approved words are listed. Premium
// gating of non-starter sets arrives with entitlements in M10.

export async function listCollections(db: Database) {
  return await db
    .select({
      description: collection.description,
      id: collection.id,
      kind: collection.kind,
      slug: collection.slug,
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
      gloss: sql<
        string | null
      >`(select ${sense.gloss} from ${sense} where ${sense.wordId} = ${word.id} order by ${sense.position} limit 1)`,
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
  get: protectedProcedure
    .input(z.object({ slug: z.string().min(1).max(100) }))
    .handler(async ({ context, input }) => {
      const found = await getCollection(context.db, input.slug);
      if (!found) {
        throw new ORPCError("NOT_FOUND");
      }
      return found;
    }),
  list: protectedProcedure.handler(({ context }) =>
    listCollections(context.db)
  ),
};
