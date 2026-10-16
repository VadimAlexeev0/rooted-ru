import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { user } from "./auth";
import { sentence, word } from "./content";

// The admin AI pipeline (plan M9, §8). A run is one Workflow started from
// /admin. Its output is applied straight away, but it lives in its own tables
// rather than on the content rows: the seed rewrites senses and sentences for
// words nobody edited, and every AI change has to stay undoable.

export const AI_RUN_KINDS = ["enrich", "audio"] as const;
export const AI_RUN_STATUSES = [
  "running",
  "complete",
  "errored",
  "cancelled",
] as const;
export type AiRunKind = (typeof AI_RUN_KINDS)[number];
export type AiRunStatus = (typeof AI_RUN_STATUSES)[number];

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

/** One pipeline run: what it covered, how far it got and what it cost. */
export const aiRun = sqliteTable(
  "ai_run",
  {
    /** Words finished (applied or skipped). */
    applied: integer("applied").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(now)
      .notNull(),
    error: text("error"),
    /** The estimate shown before the run started, in US dollars. */
    estimateUsd: real("estimate_usd").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    id: integer("id").primaryKey({ autoIncrement: true }),
    inputTokens: integer("input_tokens").notNull().default(0),
    /** The Workflow instance running it. */
    instanceId: text("instance_id"),
    kind: text("kind", { enum: AI_RUN_KINDS }).notNull(),
    model: text("model").notNull(),
    outputTokens: integer("output_tokens").notNull().default(0),
    /** When the whole run was undone. */
    revertedAt: integer("reverted_at", { mode: "timestamp_ms" }),
    /** Which words it covers, e.g. { fromRank: 1, toRank: 500 }, as JSON. */
    scope: text("scope", { mode: "json" }).$type<AiRunScope>().notNull(),
    startedBy: text("started_by").references(() => user.id, {
      onDelete: "set null",
    }),
    status: text("status", { enum: AI_RUN_STATUSES })
      .notNull()
      .default("running"),
    /** Word ids in the run, in order, fixed when it starts. */
    wordIds: text("word_ids", { mode: "json" }).$type<number[]>().notNull(),
  },
  (table) => [index("ai_run_created_idx").on(table.createdAt)]
);

export interface AiRunScope {
  fromRank: number;
  toRank: number;
  /** Skip words that already have current AI output. */
  onlyNew: boolean;
}

/**
 * The AI's output for one word in one run. A word's live output is the row
 * with `current` set; undoing it clears `current` and the word falls back to
 * its previous output, or to the seed's.
 */
export const wordEnrichment = sqliteTable(
  "word_enrichment",
  {
    /** The sentence shown on study cards, picked from the word's examples. */
    cardSentenceId: integer("card_sentence_id").references(() => sentence.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(now)
      .notNull(),
    current: integer("current", { mode: "boolean" }).notNull().default(true),
    /**
     * Short learner glosses keyed by sense position, as JSON:
     * { "0": "lock", "1": "castle" }. The full seed gloss stays on `sense`.
     */
    glosses: text("glosses", { mode: "json" })
      .$type<Record<string, string>>()
      .notNull(),
    /** Example sentences the AI judged wrong or unhelpful, hidden from learners. */
    hiddenSentenceIds: text("hidden_sentence_ids", { mode: "json" })
      .$type<number[]>()
      .notNull(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    revertedAt: integer("reverted_at", { mode: "timestamp_ms" }),
    runId: integer("run_id")
      .notNull()
      .references(() => aiRun.id, { onDelete: "cascade" }),
    /** Two or three English sentences on usage, or null when there's nothing useful to say. */
    usageNote: text("usage_note"),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("word_enrichment_run_word_idx").on(table.runId, table.wordId),
    // At most one live row per word.
    uniqueIndex("word_enrichment_current_idx")
      .on(table.wordId)
      .where(sql`${table.current} = 1`),
  ]
);

export const WORD_FLAG_KINDS = [
  "stress",
  "gender",
  "aspect",
  "sense",
  "homograph",
  "other",
] as const;
export const WORD_FLAG_STATUSES = ["open", "fixed", "dismissed"] as const;
export type WordFlagKind = (typeof WORD_FLAG_KINDS)[number];

/**
 * A likely error the AI found but is not allowed to fix (stress, gender,
 * aspect, missing senses): an editor checks it in /admin.
 */
export const wordFlag = sqliteTable(
  "word_flag",
  {
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(now)
      .notNull(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind", { enum: WORD_FLAG_KINDS }).notNull(),
    note: text("note").notNull(),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
    runId: integer("run_id").references(() => aiRun.id, {
      onDelete: "set null",
    }),
    status: text("status", { enum: WORD_FLAG_STATUSES })
      .notNull()
      .default("open"),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    index("word_flag_status_idx").on(table.status, table.createdAt),
    index("word_flag_word_idx").on(table.wordId),
  ]
);
