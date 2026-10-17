import { wordEnrichment } from "@rooted-ru/db/schema/ai";
import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

// How a word's live AI output (its `current` word_enrichment row) shows up in
// learner queries. Each helper is a correlated subquery, so a word without AI
// output reads exactly as the seed wrote it.

/**
 * The learner gloss for a sense, falling back to the seed gloss. Pass the
 * sense's word id, position and gloss columns.
 */
export const learnerGloss = (
  wordId: SQLiteColumn | SQL,
  position: SQLiteColumn | SQL,
  gloss: SQLiteColumn | SQL
): SQL<string> =>
  sql<string>`coalesce((select json_extract(ae.glosses, '$."' || ${position} || '"') from ${wordEnrichment} ae where ae.word_id = ${wordId} and ae.current = 1), ${gloss})`;

/** Sorts the word's card sentence first (use with `desc`). */
export const isCardSentence = (
  wordId: SQLiteColumn,
  sentenceId: SQLiteColumn
): SQL<number> =>
  sql<number>`coalesce((select ae.card_sentence_id = ${sentenceId} from ${wordEnrichment} ae where ae.word_id = ${wordId} and ae.current = 1), 0)`;

/** True unless the AI hid this sentence for this word. */
export const notHiddenSentence = (
  wordId: SQLiteColumn,
  sentenceId: SQLiteColumn
): SQL =>
  sql`not exists (select 1 from ${wordEnrichment} ae, json_each(ae.hidden_sentence_ids) h where ae.word_id = ${wordId} and ae.current = 1 and h.value = ${sentenceId})`;

/**
 * The AI's rank for a sense ("core", "useful" or "rare"), or null before it
 * ranked the word. Pass the sense's word id and position columns.
 */
export const senseRank = (
  wordId: SQLiteColumn | SQL,
  position: SQLiteColumn | SQL
): SQL<string | null> =>
  sql<
    string | null
  >`(select json_extract(ae.sense_ranks, '$."' || ${position} || '"') from ${wordEnrichment} ae where ae.word_id = ${wordId} and ae.current = 1)`;

/** Sort key for senses by rank: core 0, useful or unranked 1, rare 2. */
export const senseRankOrder = (
  wordId: SQLiteColumn | SQL,
  position: SQLiteColumn | SQL
): SQL<number> =>
  sql<number>`case ${senseRank(wordId, position)} when 'core' then 0 when 'rare' then 2 else 1 end`;

/** The word's emoji from its live AI output, if it has one. */
export const wordEmoji = (wordId: SQLiteColumn | SQL): SQL<string | null> =>
  sql<
    string | null
  >`(select ae.emoji from ${wordEnrichment} ae where ae.word_id = ${wordId} and ae.current = 1)`;

/** The word's CEFR level from its live AI output (display only). */
export const wordCefr = (wordId: SQLiteColumn | SQL): SQL<string | null> =>
  sql<
    string | null
  >`(select ae.cefr from ${wordEnrichment} ae where ae.word_id = ${wordId} and ae.current = 1)`;
