import { ORPCError } from "@orpc/server";
import { searchTerms, stripStress } from "@rooted-ru/content";
import type { Database } from "@rooted-ru/db";
import { wordEnrichment } from "@rooted-ru/db/schema/ai";
import {
  collection,
  collectionWord,
  root,
  searchTerm,
  sense,
  sentence,
  sentenceWord,
  word,
  wordForm,
  wordRelation,
  wordRoot,
} from "@rooted-ru/db/schema/content";
import type { ReviewState } from "@rooted-ru/db/schema/content";
import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  sql,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { alias } from "drizzle-orm/sqlite-core";

import { wordEnrichmentHistory } from "../ai/enrich";
import { flagsForWord } from "../ai/flags";
import { glossOf } from "../gloss";
import { searchMatch } from "../routers/words";
import { chunks } from "../study/plan";

// The content editor (plan §4, M8). Editors see every row whatever its review
// state. An edit sets the word's `edited_at`, so a re-seed leaves the word and
// its children alone; approving doesn't, since the seed never touches review.

/** The content source for rows an editor wrote (seed/sources.json). */
const EDITOR_SOURCE = "rooted";
/** search_term rows per insert: 4 columns each, under 100 parameters. */
const TERMS_PER_INSERT = 20;

type Statement = BatchItem<"sqlite">;

async function runBatch(db: Database, statements: Statement[]) {
  const [first, ...rest] = statements;
  if (first) {
    await db.batch([first, ...rest]);
  }
}

export interface WordFilter {
  query?: string;
  review?: ReviewState;
  /** true: only words the seed held back; false: only words it didn't. */
  held?: boolean;
  pos?: string;
  page: number;
  pageSize: number;
}

function heldCondition(held: boolean | undefined) {
  if (held === undefined) {
    return;
  }
  return held ? isNotNull(word.heldReason) : isNull(word.heldReason);
}

/** Words for the editor's list, most frequent first. */
export async function listWords(db: Database, filter: WordFilter) {
  const match = filter.query ? searchMatch(filter.query) : null;
  const where = and(
    filter.review ? eq(word.review, filter.review) : undefined,
    heldCondition(filter.held),
    filter.pos ? sql`${word.pos} = ${filter.pos}` : undefined,
    match
      ? inArray(
          word.id,
          db
            .select({ id: searchTerm.wordId })
            .from(searchTerm)
            .where(match.where)
        )
      : undefined
  );
  const [items, totals] = await db.batch([
    db
      .select({
        editedAt: word.editedAt,
        frequencyRank: word.frequencyRank,
        gloss: glossOf(word),
        heldReason: word.heldReason,
        id: word.id,
        lemma: word.lemma,
        pos: word.pos,
        review: word.review,
        slug: word.slug,
      })
      .from(word)
      .where(where)
      .orderBy(asc(word.frequencyRank), asc(word.id))
      .limit(filter.pageSize)
      .offset(filter.page * filter.pageSize),
    db.select({ total: count() }).from(word).where(where),
  ]);
  return { items, total: totals[0]?.total ?? 0 };
}

/** Everything about one word, whatever the review state of each part. */
export async function getAdminWord(db: Database, id: number) {
  const [found] = await db.select().from(word).where(eq(word.id, id)).limit(1);
  if (!found) {
    throw new ORPCError("NOT_FOUND");
  }
  const related = alias(word, "related");
  // Separate queries rather than one batch: D1 batches key joined rows by
  // column name, and these joins share names (id, review).
  const [senses, forms, relations, roots, sentences, collections, ai, flags] =
    await Promise.all([
      db
        .select({
          gloss: sense.gloss,
          id: sense.id,
          labels: sense.labels,
          position: sense.position,
          sourceId: sense.sourceId,
        })
        .from(sense)
        .where(eq(sense.wordId, id))
        .orderBy(asc(sense.position)),
      db
        .select({ form: wordForm.form, id: wordForm.id, tags: wordForm.tags })
        .from(wordForm)
        .where(eq(wordForm.wordId, id))
        .orderBy(asc(wordForm.position)),
      db
        .select({
          id: related.id,
          kind: wordRelation.kind,
          lemma: related.lemma,
          review: related.review,
          slug: related.slug,
        })
        .from(wordRelation)
        .innerJoin(related, eq(related.id, wordRelation.relatedWordId))
        .where(eq(wordRelation.wordId, id))
        .orderBy(asc(related.frequencyRank)),
      db
        .select({
          alternants: root.alternants,
          gloss: root.gloss,
          linkReview: wordRoot.review,
          root: root.root,
          rootId: root.id,
          rootReview: root.review,
        })
        .from(wordRoot)
        .innerJoin(root, eq(root.id, wordRoot.rootId))
        .where(eq(wordRoot.wordId, id))
        .orderBy(asc(wordRoot.position)),
      db
        .select({
          author: sentence.author,
          editedAt: sentence.editedAt,
          en: sentence.en,
          id: sentence.id,
          review: sentence.review,
          ru: sentence.ru,
          senseId: sentenceWord.senseId,
          sourceId: sentence.sourceId,
        })
        .from(sentenceWord)
        .innerJoin(sentence, eq(sentence.id, sentenceWord.sentenceId))
        .where(eq(sentenceWord.wordId, id))
        .orderBy(asc(sentence.maxRank), asc(sentence.id)),
      db
        .select({
          id: collection.id,
          slug: collection.slug,
          title: collection.title,
        })
        .from(collectionWord)
        .innerJoin(collection, eq(collection.id, collectionWord.collectionId))
        .where(eq(collectionWord.wordId, id)),
      wordEnrichmentHistory(db, id),
      flagsForWord(db, id),
    ]);
  return {
    ...found,
    // AI output for this word (plan M9): the live row first, then earlier runs.
    ai,
    collections,
    flags,
    forms,
    relations,
    roots,
    senses: senses.map((s) => ({ ...s, labels: s.labels ?? [] })),
    sentences,
  };
}

/** Rewrites a word's search_term rows from its lemma, forms and senses. */
export async function rebuildSearch(db: Database, wordId: number) {
  const [[found], forms, senses] = await db.batch([
    db.select({ lemma: word.lemma }).from(word).where(eq(word.id, wordId)),
    db
      .select({ form: wordForm.form })
      .from(wordForm)
      .where(eq(wordForm.wordId, wordId)),
    db
      .select({ gloss: sense.gloss })
      .from(sense)
      .where(eq(sense.wordId, wordId))
      .orderBy(asc(sense.position)),
  ]);
  if (!found) {
    return;
  }
  const rows = searchTerms({ forms, lemma: found.lemma, senses }).map(
    (term) => ({ ...term, wordId })
  );
  await runBatch(db, [
    db.delete(searchTerm).where(eq(searchTerm.wordId, wordId)),
    ...chunks(rows, TERMS_PER_INSERT).map((part) =>
      db.insert(searchTerm).values(part)
    ),
  ]);
}

export interface WordPatch {
  animate?: boolean | null;
  aspect?: (typeof word.$inferSelect)["aspect"];
  gender?: (typeof word.$inferSelect)["gender"];
  heldReason?: string | null;
  ipa?: string | null;
  lemma?: string;
  pos?: (typeof word.$inferSelect)["pos"];
  translit?: string;
}

/** Edits a word's headword and grammar. */
export async function updateWord(
  db: Database,
  id: number,
  patch: WordPatch,
  now: Date
) {
  const changes = {
    ...patch,
    ...(patch.lemma ? { bare: stripStress(patch.lemma) } : {}),
    editedAt: now,
  };
  const updated = await db
    .update(word)
    .set(changes)
    .where(eq(word.id, id))
    .returning({ id: word.id });
  if (updated.length === 0) {
    throw new ORPCError("NOT_FOUND");
  }
  if (patch.lemma) {
    await rebuildSearch(db, id);
  }
}

export interface SenseInput {
  /** An existing sense of this word; omitted for a new one. */
  id?: number;
  gloss: string;
  labels: string[];
}

/**
 * The AI's short glosses and sense ranks are keyed by sense position, so
 * when an editor reorders, removes or rewrites senses they move with their
 * sense. A sense whose meaning the editor rewrote loses its AI gloss: the
 * editor's wording wins.
 */
async function remapEnrichment(
  db: Database,
  wordId: number,
  before: { id: number; position: number; gloss: string }[],
  after: SenseInput[]
): Promise<Statement[]> {
  const [current] = await db
    .select({
      glosses: wordEnrichment.glosses,
      id: wordEnrichment.id,
      senseRanks: wordEnrichment.senseRanks,
    })
    .from(wordEnrichment)
    .where(
      and(eq(wordEnrichment.wordId, wordId), eq(wordEnrichment.current, true))
    )
    .limit(1);
  if (!current) {
    return [];
  }
  const old = new Map(before.map((row) => [row.id, row]));
  const glosses: Record<string, string> = {};
  const senseRanks: typeof current.senseRanks = {};
  for (const [position, input] of after.entries()) {
    const was = input.id === undefined ? undefined : old.get(input.id);
    if (!was) {
      continue;
    }
    const from = String(was.position);
    const to = String(position);
    const rank = current.senseRanks[from];
    if (rank) {
      senseRanks[to] = rank;
    }
    const short = current.glosses[from];
    if (short && was.gloss.trim() === input.gloss.trim()) {
      glosses[to] = short;
    }
  }
  return [
    db
      .update(wordEnrichment)
      .set({ glosses, senseRanks })
      .where(eq(wordEnrichment.id, current.id)),
  ];
}

/**
 * Replaces a word's senses with the given list, in order: listed senses are
 * kept (and edited), unlisted ones deleted, ones without an id added.
 */
export async function setSenses(
  db: Database,
  wordId: number,
  senses: SenseInput[],
  now: Date
) {
  const existing = await db
    .select({ gloss: sense.gloss, id: sense.id, position: sense.position })
    .from(sense)
    .where(eq(sense.wordId, wordId));
  const own = new Set(existing.map((row) => row.id));
  const keptIds = senses.flatMap((s) => (s.id === undefined ? [] : [s.id]));
  if (keptIds.some((id) => !own.has(id))) {
    throw new ORPCError("BAD_REQUEST", { message: "not a sense of this word" });
  }
  const [found] = await db
    .select({ id: word.id })
    .from(word)
    .where(eq(word.id, wordId));
  if (!found) {
    throw new ORPCError("NOT_FOUND");
  }

  const statements: Statement[] = [
    db
      .delete(sense)
      .where(
        and(
          eq(sense.wordId, wordId),
          keptIds.length > 0 ? notInArray(sense.id, keptIds) : undefined
        )
      ),
  ];
  // (word, position) is unique, so park kept senses on negative positions
  // before writing the final order.
  for (const [index, id] of keptIds.entries()) {
    statements.push(
      db
        .update(sense)
        .set({ position: -(index + 1) })
        .where(eq(sense.id, id))
    );
  }
  for (const [position, input] of senses.entries()) {
    const values = {
      gloss: input.gloss.trim(),
      labels: input.labels,
      position,
    };
    statements.push(
      input.id === undefined
        ? db
            .insert(sense)
            .values({ ...values, sourceId: EDITOR_SOURCE, wordId })
        : db.update(sense).set(values).where(eq(sense.id, input.id))
    );
  }
  statements.push(
    db.update(word).set({ editedAt: now }).where(eq(word.id, wordId)),
    ...(await remapEnrichment(db, wordId, existing, senses))
  );
  await runBatch(db, statements);
  await rebuildSearch(db, wordId);
}

export const REVIEW_TARGETS = [
  "word",
  "sentence",
  "root",
  "collection",
] as const;
export type ReviewTarget = (typeof REVIEW_TARGETS)[number];

const reviewTables = { collection, root, sentence, word } as const;

/**
 * Approves or rejects rows in bulk. Approving a word also clears the reason
 * the seed held it back, since learners only see words with none.
 */
export async function setReview(
  db: Database,
  target: ReviewTarget,
  ids: number[],
  review: ReviewState
) {
  const table = reviewTables[target];
  const statements: Statement[] = chunks(ids).map((part) => {
    if (target === "word" && review === "approved") {
      return db
        .update(word)
        .set({ heldReason: null, review })
        .where(inArray(word.id, part));
    }
    return db.update(table).set({ review }).where(inArray(table.id, part));
  });
  await runBatch(db, statements);
}

/** Approves or rejects one word–root link. */
export async function setRootLinkReview(
  db: Database,
  wordId: number,
  rootId: number,
  review: ReviewState
) {
  await db
    .update(wordRoot)
    .set({ review })
    .where(and(eq(wordRoot.wordId, wordId), eq(wordRoot.rootId, rootId)));
}

/** Edits an example sentence; the seed then leaves it alone. */
export async function updateSentence(
  db: Database,
  id: number,
  patch: { ru?: string; en?: string },
  now: Date
) {
  const updated = await db
    .update(sentence)
    .set({ ...patch, editedAt: now })
    .where(eq(sentence.id, id))
    .returning({ id: sentence.id });
  if (updated.length === 0) {
    throw new ORPCError("NOT_FOUND");
  }
}

/** Sentences for the review queue, with the first word each illustrates. */
export async function listSentences(
  db: Database,
  filter: { review?: ReviewState; page: number; pageSize: number }
) {
  const where = filter.review ? eq(sentence.review, filter.review) : undefined;
  const firstWord = sql<
    number | null
  >`(select sw.word_id from ${sentenceWord} sw where sw.sentence_id = ${sentence}.id order by sw.position limit 1)`;
  const [items, totals] = await db.batch([
    db
      .select({
        author: sentence.author,
        en: sentence.en,
        id: sentence.id,
        review: sentence.review,
        ru: sentence.ru,
        sourceId: sentence.sourceId,
        wordId: firstWord,
      })
      .from(sentence)
      .where(where)
      .orderBy(asc(sentence.maxRank), asc(sentence.id))
      .limit(filter.pageSize)
      .offset(filter.page * filter.pageSize),
    db.select({ total: count() }).from(sentence).where(where),
  ]);
  return { items, total: totals[0]?.total ?? 0 };
}
