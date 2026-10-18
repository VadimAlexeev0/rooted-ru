import { ORPCError } from "@orpc/server";
import { foldYo, stripStress } from "@rooted-ru/content";
import type { Database } from "@rooted-ru/db";
import { wordEnrichment } from "@rooted-ru/db/schema/ai";
import {
  sentence,
  sentenceWord,
  word,
  wordForm,
} from "@rooted-ru/db/schema/content";
import { and, asc, count, eq, sql } from "drizzle-orm";

// Draft example sentences (plan M9). The AI writes one for a word whose
// examples are missing or poor; nothing reaches learners until an editor
// accepts it here, edited or not. Accepting adds an approved sentence;
// dismissing keeps the draft as a rejected one. Either way its source_ref
// (ai-draft:<word id>) takes the word off the queue.

const EDITOR_SOURCE = "rooted";

export const draftRef = (wordId: number) => `ai-draft:${wordId}`;

/** A sentence's words, without punctuation, stress or ё. */
export function tokens(text: string): string[] {
  return (
    foldYo(stripStress(text))
      .toLowerCase()
      .match(/[\p{L}-]+/gu) ?? []
  );
}

const handled = sql`exists (select 1 from ${sentence} s where s.source_ref = 'ai-draft:' || ${word.id})`;
const approvedExamples = sql<number>`(select count(*) from ${sentenceWord} sw join ${sentence} s on s.id = sw.sentence_id and s.review = 'approved' where sw.word_id = ${word.id})`;

const pending = and(
  eq(wordEnrichment.current, true),
  sql`${wordEnrichment.draftSentence} is not null`,
  sql`not ${handled}`
);

/**
 * Drafts waiting for an editor: words with no approved example first,
 * then the most common.
 */
export async function listDrafts(
  db: Database,
  filter: { page: number; pageSize: number }
) {
  const [items, totals] = await db.batch([
    db
      .select({
        draft: wordEnrichment.draftSentence,
        examples: approvedExamples,
        frequencyRank: word.frequencyRank,
        lemma: word.lemma,
        wordId: word.id,
      })
      .from(wordEnrichment)
      .innerJoin(word, eq(word.id, wordEnrichment.wordId))
      .where(pending)
      .orderBy(sql`${approvedExamples} > 0`, asc(word.frequencyRank))
      .limit(filter.pageSize)
      .offset(filter.page * filter.pageSize),
    db
      .select({ total: count() })
      .from(wordEnrichment)
      .innerJoin(word, eq(word.id, wordEnrichment.wordId))
      .where(pending),
  ]);
  return { items, total: totals[0]?.total ?? 0 };
}

async function claim(
  db: Database,
  wordId: number,
  text: { ru: string; en: string },
  review: "approved" | "rejected",
  now: Date
) {
  const [target] = await db
    .select({ rank: word.frequencyRank })
    .from(word)
    .where(eq(word.id, wordId))
    .limit(1);
  if (!target) {
    throw new ORPCError("NOT_FOUND");
  }
  const words = tokens(text.ru);
  const [created] = await db
    .insert(sentence)
    .values({
      editedAt: now,
      en: text.en,
      maxRank: target.rank,
      review,
      ru: text.ru,
      sourceId: EDITOR_SOURCE,
      sourceRef: draftRef(wordId),
      tokenCount: words.length,
    })
    .onConflictDoNothing()
    .returning({ id: sentence.id });
  if (!created) {
    throw new ORPCError("CONFLICT", { message: "already-handled" });
  }
  return { sentenceId: created.id, words };
}

/** Adds the draft, as edited, as an approved example of the word. */
export async function acceptDraft(
  db: Database,
  wordId: number,
  text: { ru: string; en: string },
  now: Date
) {
  const { sentenceId, words } = await claim(db, wordId, text, "approved", now);
  // Where the word sits in the sentence, from its forms; first if not found.
  const forms = await db
    .select({ bare: wordForm.bare })
    .from(wordForm)
    .where(eq(wordForm.wordId, wordId));
  const [own] = await db
    .select({ bare: word.bare })
    .from(word)
    .where(eq(word.id, wordId));
  const spellings = new Set(
    [...forms.map((form) => form.bare), own?.bare ?? ""].map((bare) =>
      foldYo(bare).toLowerCase()
    )
  );
  const position = Math.max(
    0,
    words.findIndex((token) => spellings.has(token))
  );
  await db.insert(sentenceWord).values({ position, sentenceId, wordId });
  return { sentenceId };
}

/** Takes the draft off the queue without showing it to anyone. */
export async function dismissDraft(db: Database, wordId: number, now: Date) {
  const [found] = await db
    .select({ draft: wordEnrichment.draftSentence })
    .from(wordEnrichment)
    .where(
      and(eq(wordEnrichment.wordId, wordId), eq(wordEnrichment.current, true))
    )
    .limit(1);
  if (!found?.draft) {
    throw new ORPCError("NOT_FOUND");
  }
  await claim(db, wordId, found.draft, "rejected", now);
  return { dismissed: true as const };
}
