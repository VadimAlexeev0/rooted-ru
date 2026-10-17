import type { Database } from "@rooted-ru/db";
import { wordFlag } from "@rooted-ru/db/schema/ai";
import type { WORD_FLAG_STATUSES, WordFlagKind } from "@rooted-ru/db/schema/ai";
import { word } from "@rooted-ru/db/schema/content";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";

import { glossOf } from "../gloss";

// Likely errors the AI found but may not fix (plan §8): stress, gender,
// aspect, missing senses, homographs. An editor checks each in /admin.

export type FlagStatus = (typeof WORD_FLAG_STATUSES)[number];

/**
 * Triage order: what a learner would study wrong (stress, gender, aspect)
 * before what they'd only miss (senses, everything else).
 */
export const FLAG_PRIORITY: readonly WordFlagKind[] = [
  "stress",
  "gender",
  "aspect",
  "homograph",
  "refused",
  "sense",
  "other",
];

const priority = sql`case ${wordFlag.kind} ${sql.join(
  FLAG_PRIORITY.map((kind, at) => sql`when ${kind} then ${at}`),
  sql` `
)} else ${FLAG_PRIORITY.length} end`;

/**
 * Flags with one status, optionally of one kind: the most harmful kinds
 * first, then the most common words, which learners meet soonest.
 */
export async function listFlags(
  db: Database,
  input: {
    status: FlagStatus;
    kind?: WordFlagKind;
    page: number;
    pageSize: number;
  }
) {
  const where = and(
    eq(wordFlag.status, input.status),
    input.kind ? eq(wordFlag.kind, input.kind) : undefined
  );
  const [rows, [total], kinds] = await db.batch([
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
      .where(where)
      .orderBy(
        priority,
        sql`${word.frequencyRank} is null`,
        asc(word.frequencyRank),
        desc(wordFlag.id)
      )
      .limit(input.pageSize)
      .offset(input.page * input.pageSize),
    db.select({ total: count() }).from(wordFlag).where(where),
    db
      .select({ kind: wordFlag.kind, total: count() })
      .from(wordFlag)
      .where(eq(wordFlag.status, input.status))
      .groupBy(wordFlag.kind),
  ]);
  return { kinds, rows, total: total?.total ?? 0 };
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
