import { ORPCError } from "@orpc/server";
import type { Database } from "@rooted-ru/db";
import { collection, collectionWord, word } from "@rooted-ru/db/schema/content";
import { asc, count, eq, max } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { glossOf } from "../gloss";
import { isUniqueViolation } from "../study/errors";
import { chunks } from "../study/plan";

// Curated Explore sets (plan §4, M8). An editor's change sets `edited_at`, so
// a re-seed keeps the set's title, order and words.

const EDITOR_SOURCE = "rooted";
/** collection_word rows per insert: 3 columns each. */
const WORDS_PER_INSERT = 30;

export type CollectionKind = (typeof collection.$inferSelect)["kind"];

export interface CollectionPatch {
  description?: string | null;
  kind?: CollectionKind;
  slug?: string;
  starter?: boolean;
  title?: string;
}

/** Every set, in Explore order, with its word count. */
export async function listAdminCollections(db: Database) {
  return await db
    .select({
      editedAt: collection.editedAt,
      id: collection.id,
      kind: collection.kind,
      review: collection.review,
      slug: collection.slug,
      starter: collection.starter,
      title: collection.title,
      wordCount: count(collectionWord.wordId),
    })
    .from(collection)
    .leftJoin(collectionWord, eq(collectionWord.collectionId, collection.id))
    .groupBy(collection.id)
    .orderBy(asc(collection.position), asc(collection.id));
}

export async function getAdminCollection(db: Database, id: number) {
  const [found] = await db
    .select()
    .from(collection)
    .where(eq(collection.id, id))
    .limit(1);
  if (!found) {
    throw new ORPCError("NOT_FOUND");
  }
  const words = await db
    .select({
      gloss: glossOf(word),
      id: word.id,
      lemma: word.lemma,
      review: word.review,
      slug: word.slug,
    })
    .from(collectionWord)
    .innerJoin(word, eq(word.id, collectionWord.wordId))
    .where(eq(collectionWord.collectionId, id))
    .orderBy(asc(collectionWord.position));
  return { ...found, words };
}

const slugTaken = (error: unknown) => {
  if (isUniqueViolation(error, "collection")) {
    return new ORPCError("CONFLICT", { message: "slug-taken" });
  }
  return error;
};

/** A new set, pending review, at the end of the Explore order. */
export async function createCollection(
  db: Database,
  input: Required<Omit<CollectionPatch, "description">> & {
    description?: string | null;
  },
  now: Date
) {
  const [last] = await db
    .select({ position: max(collection.position) })
    .from(collection);
  try {
    const [created] = await db
      .insert(collection)
      .values({
        ...input,
        editedAt: now,
        position: (last?.position ?? -1) + 1,
        sourceId: EDITOR_SOURCE,
      })
      .returning({ id: collection.id });
    return created;
  } catch (error) {
    throw slugTaken(error);
  }
}

export async function updateCollection(
  db: Database,
  id: number,
  patch: CollectionPatch,
  now: Date
) {
  try {
    const updated = await db
      .update(collection)
      .set({ ...patch, editedAt: now })
      .where(eq(collection.id, id))
      .returning({ id: collection.id });
    if (updated.length === 0) {
      throw new ORPCError("NOT_FOUND");
    }
  } catch (error) {
    throw slugTaken(error);
  }
}

/** Replaces a set's words with the given list, in order. */
export async function setCollectionWords(
  db: Database,
  id: number,
  wordIds: number[],
  now: Date
) {
  const unique = [...new Set(wordIds)];
  const rows = unique.map((wordId, position) => ({
    collectionId: id,
    position,
    wordId,
  }));
  const statements: BatchItem<"sqlite">[] = [
    db.delete(collectionWord).where(eq(collectionWord.collectionId, id)),
    ...chunks(rows, WORDS_PER_INSERT).map((part) =>
      db.insert(collectionWord).values(part)
    ),
    db.update(collection).set({ editedAt: now }).where(eq(collection.id, id)),
  ];
  const [first, ...rest] = statements;
  if (first) {
    await db.batch([first, ...rest]);
  }
}

/** Sets the Explore order: the listed sets first, in the given order. */
export async function reorderCollections(
  db: Database,
  ids: number[],
  now: Date
) {
  const [first, ...rest] = ids.map((id, position) =>
    db
      .update(collection)
      .set({ editedAt: now, position })
      .where(eq(collection.id, id))
  );
  if (first) {
    await db.batch([first, ...rest]);
  }
}
