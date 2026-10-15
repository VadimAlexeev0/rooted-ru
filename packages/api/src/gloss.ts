import { sense } from "@rooted-ru/db/schema/content";
import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

/**
 * The first sense's gloss of `table` (word or an alias of it), for lists.
 *
 * The correlation is written out with explicit names: in a single-table
 * select drizzle renders columns unqualified, and an unqualified "id" inside
 * the subquery binds to sense.id instead of the outer word's id.
 */
export const glossOf = (table: SQLiteTable): SQL<string | null> =>
  sql<
    string | null
  >`(select g.gloss from ${sense} g where g.word_id = ${table}.id order by g.position limit 1)`;
