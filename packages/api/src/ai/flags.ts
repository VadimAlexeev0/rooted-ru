import type { Database } from "@rooted-ru/db";
import { wordFlag } from "@rooted-ru/db/schema/ai";
import type { WORD_FLAG_STATUSES } from "@rooted-ru/db/schema/ai";
import { word } from "@rooted-ru/db/schema/content";
import { count, desc, eq } from "drizzle-orm";

import { glossOf } from "../gloss";

// Likely errors the AI found but may not fix (plan §8): stress, gender,
// aspect, missing senses, homographs. An editor checks each in /admin.

export type FlagStatus = (typeof WORD_FLAG_STATUSES)[number];

export async function listFlags(
  db: Database,
  input: { status: FlagStatus; page: number; pageSize: number }
) {
  const [rows, [total]] = await db.batch([
    db
      .select({
        createdAt: wordFlag.createdAt,
        gloss: glossOf(word),
        id: wordFlag.id,
        kind: wordFlag.kind,
        lemma: word.lemma,
        note: wordFlag.note,
        resolvedAt: wordFlag.resolvedAt,
        runId: wordFlag.runId,
        slug: word.slug,
        status: wordFlag.status,
        wordId: wordFlag.wordId,
      })
      .from(wordFlag)
      .innerJoin(word, eq(word.id, wordFlag.wordId))
      .where(eq(wordFlag.status, input.status))
      .orderBy(desc(wordFlag.createdAt), desc(wordFlag.id))
      .limit(input.pageSize)
      .offset(input.page * input.pageSize),
    db
      .select({ total: count() })
      .from(wordFlag)
      .where(eq(wordFlag.status, input.status)),
  ]);
  return { rows, total: total?.total ?? 0 };
}

/** Marks a flag fixed or dismissed, or reopens it. */
export async function resolveFlag(
  db: Database,
  id: number,
  status: FlagStatus,
  now: Date
) {
  await db
    .update(wordFlag)
    .set({ resolvedAt: status === "open" ? null : now, status })
    .where(eq(wordFlag.id, id));
  return { id, status };
}

/** A word's flags, open first, for the admin word editor. */
export async function flagsForWord(db: Database, wordId: number) {
  return await db
    .select({
      createdAt: wordFlag.createdAt,
      id: wordFlag.id,
      kind: wordFlag.kind,
      note: wordFlag.note,
      status: wordFlag.status,
    })
    .from(wordFlag)
    .where(eq(wordFlag.wordId, wordId))
    .orderBy(desc(eq(wordFlag.status, "open")), desc(wordFlag.id));
}
