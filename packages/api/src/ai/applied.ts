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
