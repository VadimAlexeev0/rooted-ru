import { ASPECTS, GENDERS, PARTS_OF_SPEECH } from "@rooted-ru/content";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// Content tables (M1). Learners only ever see rows whose `review` is
// "approved"; the server filters on it, never the client.
//
// The seed (seed/) writes rows as "pending" and never overwrites a row an
// editor has touched (`edited_at` set), so re-seeding keeps editors' work and
// keeps word ids stable for learner data that points at them.

export const REVIEW_STATES = ["pending", "approved", "rejected"] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => new Date())
    .notNull(),
};

const review = () =>
  text("review", { enum: REVIEW_STATES }).default("pending").notNull();

/**
 * Where content came from, with its licence and attribution. The Sources &
 * licences screen is built from this table; every content row points at one.
 */
export const contentSource = sqliteTable("content_source", {
  attribution: text("attribution").notNull(),
  id: text("id").primaryKey(),
  licence: text("licence").notNull(),
  licenceUrl: text("licence_url"),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
  url: text("url").notNull(),
});

const sourceId = (name = "source_id") =>
  text(name)
    .notNull()
    .references(() => contentSource.id);

/** A headword: a lexeme with its stress, grammar and frequency rank. */
export const word = sqliteTable(
  "word",
  {
    animate: integer("animate", { mode: "boolean" }),
    aspect: text("aspect", { enum: ASPECTS }),
    /** Lemma without stress marks, ё kept: "книга". */
    bare: text("bare").notNull(),
    ...timestamps,
    /** Set when an editor changes the word; the seed then leaves it alone. */
    editedAt: integer("edited_at", { mode: "timestamp_ms" }),
    /** Where the inflected forms came from (they can differ from the senses). */
    formsSourceId: sourceId("forms_source_id"),
    /** Rank in seed/data/lemma-frequency.tsv; homographs share a rank. */
    frequencyRank: integer("frequency_rank").notNull(),
    gender: text("gender", { enum: GENDERS }),
    /** Why the seed held the word back for an editor, e.g. "proper-noun". */
    heldReason: text("held_reason"),
    id: integer("id").primaryKey({ autoIncrement: true }),
    ipa: text("ipa"),
    /** Lemma with stress marks (U+0301): "кни́га". */
    lemma: text("lemma").notNull(),
    pos: text("pos", { enum: PARTS_OF_SPEECH }).notNull(),
    review: review(),
    /** The seed build that last wrote this row. */
    seedRun: text("seed_run"),
    /** Stable natural key, also used in URLs: "kniga", "zamok-2". */
    slug: text("slug").notNull(),
    sourceId: sourceId(),
    /** Page and entry in the source, e.g. "книга#noun". */
    sourceRef: text("source_ref"),
    translit: text("translit").notNull(),
    /** Zipf frequency (log10 per billion words) from wordfreq. */
    zipf: real("zipf"),
  },
  (table) => [
    uniqueIndex("word_slug_idx").on(table.slug),
    index("word_review_rank_idx").on(table.review, table.frequencyRank),
    index("word_bare_idx").on(table.bare),
  ]
);

/** One meaning of a word, with a short English gloss. */
export const sense = sqliteTable(
  "sense",
  {
    gloss: text("gloss").notNull(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Usage labels from the source, e.g. ["colloquial"], as JSON. */
    labels: text("labels", { mode: "json" }).$type<string[]>(),
    position: integer("position").notNull(),
    sourceId: sourceId(),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("sense_word_position_idx").on(table.wordId, table.position),
  ]
);

/** An inflected form with stress, e.g. кни́гу tagged accusative singular. */
export const wordForm = sqliteTable(
  "word_form",
  {
    bare: text("bare").notNull(),
    form: text("form").notNull(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    position: integer("position").notNull(),
    /** Grammatical tags, e.g. ["accusative", "singular"], as JSON. */
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull(),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("word_form_word_position_idx").on(table.wordId, table.position),
    // The enrichment run checks usage-note stress against forms by spelling.
    index("word_form_bare_idx").on(table.bare),
  ]
);

export const WORD_RELATIONS = [
  "aspect_partner",
  "derived",
  "related",
  "synonym",
  "antonym",
] as const;
export type WordRelation = (typeof WORD_RELATIONS)[number];

/** A link between two words, e.g. чита́ть → прочита́ть (aspect_partner). */
export const wordRelation = sqliteTable(
  "word_relation",
  {
    kind: text("kind", { enum: WORD_RELATIONS }).notNull(),
    relatedWordId: integer("related_word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
    sourceId: sourceId(),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.wordId, table.relatedWordId, table.kind] }),
    index("word_relation_related_idx").on(table.relatedWordId),
  ]
);

/**
 * A root and its alternants, e.g. ход with хож, хаж, хожд, so вы́ход and
 * хожу́ land in one family.
 */
export const root = sqliteTable(
  "root",
  {
    /** Spellings of the root, main one first, as JSON. */
    alternants: text("alternants", { mode: "json" })
      .$type<string[]>()
      .notNull(),
    ...timestamps,
    editedAt: integer("edited_at", { mode: "timestamp_ms" }),
    gloss: text("gloss"),
    id: integer("id").primaryKey({ autoIncrement: true }),
    review: review(),
    /** The main spelling, e.g. "ход". */
    root: text("root").notNull(),
    sourceId: sourceId(),
    /** Source identifier, e.g. the ru.wiktionary family template name. */
    sourceRef: text("source_ref").notNull(),
  },
  (table) => [uniqueIndex("root_source_ref_idx").on(table.sourceRef)]
);

/** A word's root(s). Root links are shown to learners, so they're reviewed. */
export const wordRoot = sqliteTable(
  "word_root",
  {
    position: integer("position").notNull().default(0),
    review: review(),
    rootId: integer("root_id")
      .notNull()
      .references(() => root.id, { onDelete: "cascade" }),
    sourceId: sourceId(),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.wordId, table.rootId] }),
    index("word_root_root_idx").on(table.rootId),
  ]
);

/** An example sentence with its English translation. */
export const sentence = sqliteTable(
  "sentence",
  {
    /** Sentence author, for attribution (Tatoeba usernames). */
    author: text("author"),
    ...timestamps,
    editedAt: integer("edited_at", { mode: "timestamp_ms" }),
    en: text("en").notNull(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Highest frequency rank among the sentence's words: a difficulty proxy. */
    maxRank: integer("max_rank"),
    review: review(),
    /** Russian text, stressed where the stress is known. */
    ru: text("ru").notNull(),
    seedRun: text("seed_run"),
    sourceId: sourceId(),
    /** Stable source identifier, e.g. "tatoeba:12345-67890". */
    sourceRef: text("source_ref").notNull(),
    tokenCount: integer("token_count").notNull(),
  },
  (table) => [uniqueIndex("sentence_source_ref_idx").on(table.sourceRef)]
);

/** Which words a sentence illustrates, and for which sense if known. */
export const sentenceWord = sqliteTable(
  "sentence_word",
  {
    position: integer("position").notNull(),
    senseId: integer("sense_id").references(() => sense.id, {
      onDelete: "set null",
    }),
    sentenceId: integer("sentence_id")
      .notNull()
      .references(() => sentence.id, { onDelete: "cascade" }),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.sentenceId, table.wordId] }),
    index("sentence_word_word_idx").on(table.wordId),
  ]
);

export const AUDIO_SPEEDS = ["normal", "slow"] as const;

/** A recording in R2 of a word or a sentence. Filled by the M9 pipeline. */
export const audio = sqliteTable(
  "audio",
  {
    ...timestamps,
    durationMs: integer("duration_ms"),
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Object key in the audio R2 bucket. */
    key: text("key").notNull(),
    review: review(),
    /**
     * The AI audio run that made it (ai_run.id), so a run can be undone. No
     * foreign key: ai_run lives in ./ai, which imports this file.
     */
    runId: integer("run_id"),
    sentenceId: integer("sentence_id").references(() => sentence.id, {
      onDelete: "cascade",
    }),
    sourceId: sourceId(),
    speed: text("speed", { enum: AUDIO_SPEEDS }).default("normal").notNull(),
    voice: text("voice"),
    wordId: integer("word_id").references(() => word.id, {
      onDelete: "cascade",
    }),
  },
  (table) => [
    uniqueIndex("audio_key_idx").on(table.key),
    index("audio_word_idx").on(table.wordId),
    index("audio_sentence_idx").on(table.sentenceId),
    index("audio_run_idx").on(table.runId),
    check(
      "audio_owner_check",
      sql`(${table.wordId} is null) != (${table.sentenceId} is null)`
    ),
  ]
);

export const COLLECTION_KINDS = ["theme", "situation"] as const;

/** A curated Explore set. */
export const collection = sqliteTable(
  "collection",
  {
    ...timestamps,
    /**
     * When the set's words were last built from the AI's themes and
     * situations (plan M9). An editor's later change (edited_at after it)
     * keeps the next build away from the set.
     */
    aiBuiltAt: integer("ai_built_at", { mode: "timestamp_ms" }),
    description: text("description"),
    editedAt: integer("edited_at", { mode: "timestamp_ms" }),
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind", { enum: COLLECTION_KINDS }).notNull(),
    position: integer("position").notNull().default(0),
    review: review(),
    slug: text("slug").notNull(),
    sourceId: sourceId(),
    /** Starter sets are free; the rest need premium (checked server-side in M10). */
    starter: integer("starter", { mode: "boolean" }).default(false).notNull(),
    title: text("title").notNull(),
  },
  (table) => [uniqueIndex("collection_slug_idx").on(table.slug)]
);

export const collectionWord = sqliteTable(
  "collection_word",
  {
    collectionId: integer("collection_id")
      .notNull()
      .references(() => collection.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.collectionId, table.wordId] }),
    index("collection_word_word_idx").on(table.wordId),
  ]
);

/** A topic label, e.g. "food" from Wiktionary's topical categories. */
export const tag = sqliteTable("tag", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull(),
  slug: text("slug").notNull().unique(),
});

export const wordTag = sqliteTable(
  "word_tag",
  {
    tagId: integer("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.wordId, table.tagId] }),
    index("word_tag_tag_idx").on(table.tagId),
  ]
);

export const SEARCH_TERM_KINDS = ["russian", "latin", "english"] as const;
export type SearchTermKind = (typeof SEARCH_TERM_KINDS)[number];

/**
 * Search index, built by the seed with @rooted-ru/content's keys: Russian
 * keys of the lemma and every form, Latin keys of the romanisation, and
 * English gloss phrases. Searched by prefix on (kind, term).
 */
export const searchTerm = sqliteTable(
  "search_term",
  {
    kind: text("kind", { enum: SEARCH_TERM_KINDS }).notNull(),
    term: text("term").notNull(),
    /** Lower is a better match: 0 lemma or main gloss, 1 a form, 2 a side gloss. */
    weight: integer("weight").notNull(),
    wordId: integer("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.kind, table.term, table.wordId] }),
    index("search_term_word_idx").on(table.wordId),
  ]
);
