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
    /** The provider's message batch in flight, so cancelling the run cancels it too. */
    batchId: text("batch_id"),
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
    /** CEFR level of the word's core sense, A1 to C2. */
    cefr: text("cefr"),
    /** Looks and means like an English word. */
    cognate: integer("cognate", { mode: "boolean" }).notNull().default(false),
    collocations: text("collocations", { mode: "json" })
      .$type<{ ru: string; en: string }[]>()
      .notNull()
      .default([]),
    /** Words learners mix up with this one, resolved to dictionary entries. */
    confusables: text("confusables", { mode: "json" })
      .$type<{ wordId: number; note: string }[]>()
      .notNull()
      .default([]),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(now)
      .notNull(),
    current: integer("current", { mode: "boolean" }).notNull().default(true),
    /**
     * An AI-written example for a word with no usable sentence. Unreviewed:
     * learners don't see it until an editor approves it.
     */
    draftSentence: text("draft_sentence", { mode: "json" }).$type<{
      ru: string;
      en: string;
    }>(),
    emoji: text("emoji"),
    /** A warning about an English look-alike with another meaning. */
    falseFriend: text("false_friend"),
    /**
     * Short learner glosses keyed by sense position, as JSON:
     * { "0": "lock", "1": "castle" }. The full seed gloss stays on `sense`.
     */
    glosses: text("glosses", { mode: "json" })
      .$type<Record<string, string>>()
      .notNull(),
    /** Case and preposition patterns, ["помога́ть кому́ (+ dative)"]. */
    government: text("government", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    /** Example sentences the AI judged wrong or unhelpful, hidden from learners. */
    hiddenSentenceIds: text("hidden_sentence_ids", { mode: "json" })
      .$type<number[]>()
      .notNull(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Register of the core sense, from REGISTERS: "neutral", "vulgar", "mat"… */
    register: text("register"),
    revertedAt: integer("reverted_at", { mode: "timestamp_ms" }),
    runId: integer("run_id")
      .notNull()
      .references(() => aiRun.id, { onDelete: "cascade" }),
    /** How much each sense matters to a learner, by sense position: { "0": "core", "1": "rare" }. */
    senseRanks: text("sense_ranks", { mode: "json" })
      .$type<Record<string, "core" | "useful" | "rare">>()
      .notNull()
      .default({}),
    /** Everyday situation slugs from SITUATIONS in packages/api/src/ai/prompt.ts. */
    situations: text("situations", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    /** Topic slugs from THEMES in packages/api/src/ai/prompt.ts. */
    themes: text("themes", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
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

export const AI_RESPONSE_STATUSES = [
  "succeeded",
  "refused",
  "truncated",
  "failed",
] as const;

/**
 * Every raw model response a run paid for, stored before it is parsed or
 * applied: if the parser or the apply step has a bug, the run can be
 * rebuilt from these rows without asking the model again.
 */
export const aiResponse = sqliteTable(
  "ai_response",
  {
    /** Message batch and request id, for answers that came from a batch. */
    batchId: text("batch_id"),
    /** The model's answer text (json), empty when there is none. */
    content: text("content").notNull().default(""),
    costUsd: real("cost_usd").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(now)
      .notNull(),
    customId: text("custom_id"),
    /** Why there is no usable answer: refusal category, batch error, expiry. */
    error: text("error"),
    id: integer("id").primaryKey({ autoIncrement: true }),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    /** The user message the model was sent. */
    request: text("request").notNull().default(""),
    runId: integer("run_id")
      .notNull()
      .references(() => aiRun.id, { onDelete: "cascade" }),
    status: text("status", { enum: AI_RESPONSE_STATUSES }).notNull(),
    stopReason: text("stop_reason"),
    wordIds: text("word_ids", { mode: "json" }).$type<number[]>().notNull(),
  },
  (table) => [
    index("ai_response_run_idx").on(table.runId, table.id),
    // A batch result is stored once, however often its step is retried.
    uniqueIndex("ai_response_batch_idx").on(table.batchId, table.customId),
  ]
);

/** What the model may flag. */
export const MODEL_FLAG_KINDS = [
  "stress",
  "gender",
  "aspect",
  "sense",
  "homograph",
  "other",
] as const;
/**
 * Plus "refused": Claude's safeguards declined the word, so it has no AI
 * output and wants a human look.
 */
export const WORD_FLAG_KINDS = [...MODEL_FLAG_KINDS, "refused"] as const;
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
