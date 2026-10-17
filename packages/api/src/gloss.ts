import { shortGloss } from "@rooted-ru/content";
import { sense } from "@rooted-ru/db/schema/content";
import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { learnerGloss, senseRankOrder } from "./ai/applied";

/**
 * The main sense's gloss of `table` (word or an alias of it), for lists,
 * cards and choices: the AI's core sense once it ranked them, else the
 * first. It reads the AI's learner gloss when there is one (plan M9),
 * else shortened to card size (`shortGloss`), since a seed first sense can
 * be a whole definition. Word detail reads senses in full.
 *
 * Grammar headings ("[with prepositional]") are skipped: they aren't meanings.
 *
 * The correlation is written out with explicit names: in a single-table
 * select drizzle renders columns unqualified, and an unqualified "id" inside
 * the subquery binds to sense.id instead of the outer word's id.
 */
export const glossOf = (table: SQLiteTable): SQL<string | null> =>
  sql<
    string | null
  >`(select ${learnerGloss(sql`g.word_id`, sql`g.position`, sql`g.gloss`)} from ${sense} g where g.word_id = ${table}.id and not (g.gloss like '[%' and g.gloss like '%]') order by ${senseRankOrder(sql`g.word_id`, sql`g.position`)}, g.position limit 1)`.mapWith(
    (value: string | null) => (value ? shortGloss(value) : null)
  );
