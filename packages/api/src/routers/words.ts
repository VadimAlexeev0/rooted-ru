import { ORPCError } from "@orpc/server";
import { searchKeys } from "@rooted-ru/content";
import type { Database } from "@rooted-ru/db";
import { wordEnrichment } from "@rooted-ru/db/schema/ai";
import {
  contentSource,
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
import { REPORT_REASONS } from "@rooted-ru/db/schema/study";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { z } from "zod";

import { isCardSentence, notHiddenSentence } from "../ai/applied";
import { sentenceAudioKey, wordAudioKey } from "../ai/audio";
import { glossOf } from "../gloss";
import { protectedProcedure, publicProcedure } from "../index";
import { listSaved, setSaved, withMarks } from "../study/library";
import { reportWord } from "../study/reports";

// Learners only ever see approved content: every query below filters on
// review = 'approved' for words, root links and sentences.

const MAX_EXAMPLES = 5;
const MAX_FAMILY = 12;
const MAX_RELATED = 20;
// Sorts after every Cyrillic and Latin character, so [key, key + END) is a
// prefix range that uses the (kind, term) index.
const PREFIX_END = "￿";

const approved = eq(word.review, "approved");

const RANK_ORDER = { core: 0, rare: 2, useful: 1 } as const;
/** Unranked senses (no AI output) keep their place among useful ones. */
const rankOrder = (rank: keyof typeof RANK_ORDER | null) =>
  rank ? RANK_ORDER[rank] : RANK_ORDER.useful;

const firstGloss = glossOf(word);

const wordSummary = {
  gloss: firstGloss,
  id: word.id,
  lemma: word.lemma,
  pos: word.pos,
  slug: word.slug,
};

export async function getWord(db: Database, slug: string) {
  const [found] = await db
    .select({
      animate: word.animate,
      aspect: word.aspect,
      /** Recorded headword (plan M9), as a key under the server's /audio/. */
      audio: wordAudioKey(sql`${word}.id`),
      frequencyRank: word.frequencyRank,
      gender: word.gender,
      id: word.id,
      ipa: word.ipa,
      lemma: word.lemma,
      pos: word.pos,
      slug: word.slug,
      translit: word.translit,
    })
    .from(word)
    .where(and(eq(word.slug, slug), approved))
    .limit(1);
  if (!found) {
    return null;
  }

  const related = alias(word, "related");
  const family = alias(wordRoot, "family");
  const familyWord = alias(word, "family_word");

  const [senses, forms, relations, roots, examples, notes] = await db.batch([
    db
      .select({
        gloss: sense.gloss,
        id: sense.id,
        labels: sense.labels,
        position: sense.position,
        // The AI's short learner gloss (plan M9), when it wrote one.
        short: sql<
          string | null
        >`(select json_extract(ae.glosses, '$."' || ${sense}.position || '"') from ${wordEnrichment} ae where ae.word_id = ${sense}.word_id and ae.current = 1)`,
      })
      .from(sense)
      .where(eq(sense.wordId, found.id))
      .orderBy(asc(sense.position)),
    db
      .select({ form: wordForm.form, tags: wordForm.tags })
      .from(wordForm)
      .where(eq(wordForm.wordId, found.id))
      .orderBy(asc(wordForm.position)),
    db
      .select({
        gloss: glossOf(related),
        id: related.id,
        kind: wordRelation.kind,
        lemma: related.lemma,
        slug: related.slug,
      })
      .from(wordRelation)
      .innerJoin(
        related,
        and(
          eq(related.id, wordRelation.relatedWordId),
          eq(related.review, "approved")
        )
      )
      .where(eq(wordRelation.wordId, found.id))
      .orderBy(asc(related.frequencyRank), asc(related.id))
      .limit(MAX_RELATED),
    db
      .select({
        alternants: root.alternants,
        familyGloss: glossOf(familyWord),
        familyId: familyWord.id,
        familyLemma: familyWord.lemma,
        familySlug: familyWord.slug,
        // D1 batches return rows keyed by column name, so give columns that
        // share a name with another table's distinct aliases.
        id: sql<number>`${root.id}`.as("root_id"),
        root: sql<string>`${root.root}`.as("root_spelling"),
      })
      .from(wordRoot)
      .innerJoin(
        root,
        and(eq(root.id, wordRoot.rootId), eq(root.review, "approved"))
      )
      .leftJoin(
        family,
        and(
          eq(family.rootId, root.id),
          eq(family.review, "approved"),
          ne(family.wordId, found.id)
        )
      )
      .leftJoin(
        familyWord,
        and(eq(familyWord.id, family.wordId), eq(familyWord.review, "approved"))
      )
      .where(
        and(eq(wordRoot.wordId, found.id), eq(wordRoot.review, "approved"))
      )
      .orderBy(
        asc(wordRoot.position),
        asc(familyWord.frequencyRank),
        asc(familyWord.id)
      ),
    db
      .select({
        audio: sentenceAudioKey(sentence.id),
        author: sentence.author,
        en: sentence.en,
        id: sentence.id,
        ru: sentence.ru,
        senseId: sentenceWord.senseId,
        source: contentSource.name,
      })
      .from(sentenceWord)
      .innerJoin(
        sentence,
        and(
          eq(sentence.id, sentenceWord.sentenceId),
          eq(sentence.review, "approved")
        )
      )
      .innerJoin(contentSource, eq(contentSource.id, sentence.sourceId))
      .where(
        and(
          eq(sentenceWord.wordId, found.id),
          notHiddenSentence(sentenceWord.wordId, sentence.id)
        )
      )
      .orderBy(
        desc(isCardSentence(sentenceWord.wordId, sentence.id)),
        sql`${sentence.sourceId} = 'tatoeba' desc`,
        asc(sentence.maxRank),
        asc(sentence.id)
      )
      .limit(MAX_EXAMPLES),
    db
      .select({
        cefr: wordEnrichment.cefr,
        cognate: wordEnrichment.cognate,
        collocations: wordEnrichment.collocations,
        confusables: wordEnrichment.confusables,
        emoji: wordEnrichment.emoji,
        falseFriend: wordEnrichment.falseFriend,
        government: wordEnrichment.government,
        register: wordEnrichment.register,
        senseRanks: wordEnrichment.senseRanks,
        usageNote: wordEnrichment.usageNote,
      })
      .from(wordEnrichment)
      .where(
        and(
          eq(wordEnrichment.wordId, found.id),
          eq(wordEnrichment.current, true)
        )
      ),
  ]);

  const rootsById = new Map<
    number,
    {
      alternants: string[];
      family: {
        gloss: string | null;
        id: number;
        lemma: string;
        slug: string;
      }[];
      id: number;
      root: string;
    }
  >();
  for (const row of roots) {
    let entry = rootsById.get(row.id);
    if (!entry) {
      entry = {
        alternants: row.alternants,
        family: [],
        id: row.id,
        root: row.root,
      };
      rootsById.set(row.id, entry);
    }
    if (
      row.familyId !== null &&
      row.familySlug !== null &&
      row.familyLemma !== null &&
      entry.family.length < MAX_FAMILY &&
      !entry.family.some((member) => member.id === row.familyId)
    ) {
      entry.family.push({
        gloss: row.familyGloss,
        id: row.familyId,
        lemma: row.familyLemma,
        slug: row.familySlug,
      });
    }
  }

  const [ai] = notes;
  // Confusables link to their words, and only to approved ones.
  const confusableIds = (ai?.confusables ?? []).map((c) => c.wordId);
  const confusableWords =
    confusableIds.length > 0
      ? await db
          .select(wordSummary)
          .from(word)
          .where(and(inArray(word.id, confusableIds), approved))
      : [];
  const confusableById = new Map(confusableWords.map((w) => [w.id, w]));
  const ranks = ai?.senseRanks ?? {};

  // A word already in a root family isn't listed again under Related.
  const inFamily = new Set(
    [...rootsById.values()].flatMap((entry) => entry.family.map((m) => m.id))
  );
  return {
    ...found,
    aspectPartners: relations
      .filter((r) => r.kind === "aspect_partner")
      .map(({ kind: _kind, ...partner }) => partner),
    enrichment: ai
      ? {
          cefr: ai.cefr,
          cognate: ai.cognate,
          collocations: ai.collocations,
          confusables: ai.confusables.flatMap(({ note, wordId }) => {
            const target = confusableById.get(wordId);
            return target ? [{ note, word: target }] : [];
          }),
          emoji: ai.emoji,
          falseFriend: ai.falseFriend,
          government: ai.government,
          register: ai.register,
        }
      : null,
    examples,
    forms,
    related: relations.filter(
      (r) => r.kind !== "aspect_partner" && !inFamily.has(r.id)
    ),
    roots: [...rootsById.values()],
    // Most useful meanings first (the AI's ranking), in dictionary order
    // within a rank; rare ones are for clients to fold away.
    senses: senses
      .map(({ position, ...s }) => ({
        ...s,
        labels: s.labels ?? [],
        rank: ranks[String(position)] ?? null,
        short: s.short && s.short !== s.gloss ? s.short : null,
      }))
      .toSorted((a, b) => rankOrder(a.rank) - rankOrder(b.rank)),
    usageNote: ai?.usageNote ?? null,
  };
}

/** A prefix range on (kind, term) that the search_term primary key serves. */
function prefixOf(kind: "russian" | "latin" | "english", key: string) {
  return and(
    eq(searchTerm.kind, kind),
    gte(searchTerm.term, key),
    lt(searchTerm.term, key + PREFIX_END)
  );
}

/**
 * The search_term rows a query matches, and how well each matches: an exact
 * match beats a prefix match, a lemma or main gloss beats a form or side
 * gloss. Null when the query has nothing to search by.
 */
export function searchMatch(query: string) {
  const keys = searchKeys(query);
  if (keys.kind === "empty") {
    return null;
  }
  const exact =
    keys.kind === "russian"
      ? sql`${searchTerm.term} = ${keys.russian}`
      : sql`${searchTerm.term} in (${keys.latin}, ${keys.english})`;
  const where =
    keys.kind === "russian"
      ? prefixOf("russian", keys.russian)
      : or(
          keys.latin ? prefixOf("latin", keys.latin) : undefined,
          keys.english ? prefixOf("english", keys.english) : undefined
        );
  const score = sql<number>`min(${searchTerm.weight} * 2 + case when ${exact} then 0 else 1 end)`;
  return { score, where };
}

export async function searchWords(db: Database, query: string, limit: number) {
  const match = searchMatch(query);
  if (!match) {
    return [];
  }
  // Best match first, then more frequent words.
  return await db
    .select(wordSummary)
    .from(searchTerm)
    .innerJoin(word, and(eq(word.id, searchTerm.wordId), approved))
    .where(match.where)
    .groupBy(word.id)
    .orderBy(match.score, asc(word.frequencyRank), asc(word.id))
    .limit(limit);
}

/** Longest public list of common words. */
export const COMMON_WORDS_MAX = 1000;
/** Registers kept off public pages, though learners still meet the words. */
const OFF_PUBLIC_PAGES = ["mat", "vulgar"];

/**
 * The commonest approved words, in frequency order, for the public page of
 * common words: stressed lemma, romanisation, part of speech and the same
 * main meaning the cards show.
 */
export async function commonWords(db: Database, limit: number) {
  const rows = await db
    .select({
      gloss: firstGloss,
      lemma: word.lemma,
      pos: word.pos,
      translit: word.translit,
    })
    .from(word)
    .leftJoin(
      wordEnrichment,
      and(eq(wordEnrichment.wordId, word.id), eq(wordEnrichment.current, true))
    )
    .where(
      and(
        approved,
        or(
          isNull(wordEnrichment.register),
          notInArray(wordEnrichment.register, OFF_PUBLIC_PAGES)
        )
      )
    )
    .orderBy(asc(word.frequencyRank), asc(word.id))
    .limit(limit);
  return rows.map((row, index) => ({ ...row, rank: index + 1 }));
}

export const wordsRouter = {
  /** The commonest words, for the public page (no sign-in). */
  common: publicProcedure
    .input(
      z.object({
        limit: z
          .number()
          .int()
          .min(1)
          .max(COMMON_WORDS_MAX)
          .default(COMMON_WORDS_MAX),
      })
    )
    .handler(({ context, input }) => commonWords(context.db, input.limit)),
  /** Word detail: meanings, forms, aspect pair, related words, root family, examples. */
  get: protectedProcedure
    .input(z.object({ slug: z.string().min(1).max(100) }))
    .handler(async ({ context, input }) => {
      const found = await getWord(context.db, input.slug);
      if (!found) {
        throw new ORPCError("NOT_FOUND");
      }
      return found;
    }),
  /** "Report a problem" with a word, for the admin queue (spec §7.5). */
  report: protectedProcedure
    .input(
      z.object({
        note: z.string().max(1000).optional(),
        reason: z.enum(REPORT_REASONS),
        wordId: z.number().int().min(1),
      })
    )
    .handler(({ context, input }) =>
      reportWord(context.db, context.session.user.id, input, new Date())
    ),
  /** Bookmark or un-bookmark a word ("Saved" on the Words tab). */
  save: protectedProcedure
    .input(z.object({ saved: z.boolean(), wordId: z.number().int().min(1) }))
    .handler(({ context, input }) =>
      setSaved(context.db, context.session.user.id, input.wordId, input.saved)
    ),
  /** The learner's saved words, newest first or least known first. */
  saved: protectedProcedure
    .input(z.object({ sort: z.enum(["recent", "stage"]).default("recent") }))
    .handler(({ context, input }) =>
      listSaved(context.db, context.session.user.id, input.sort)
    ),
  /**
   * Search by Russian (stress and ё/е ignored, any form), romanised Russian
   * ("privet") or English ("hello").
   */
  search: protectedProcedure
    .input(
      z.object({
        limit: z.number().int().min(1).max(50).default(20),
        query: z.string().max(100),
      })
    )
    .handler(async ({ context, input }) => {
      const found = await searchWords(context.db, input.query, input.limit);
      return withMarks(context.db, context.session.user.id, found);
    }),
};
