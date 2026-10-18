import { MOTIVATIONS } from "@rooted-ru/content";
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { user } from "./auth";
import { word } from "./content";

// Study tables (M3). The rules from plan §5:
// - A word has no learning state until it is answered. Serving a card is
//   recorded on the session card, never on the word.
// - Only study answers schedule. Practice results go to practice_log, which
//   the scheduler never reads.
// - Every answer is one review_log row keyed by (session, card, attempt), so
//   a retried submit is a no-op rather than a second review.

export const MEMORY_PHASES = ["learning", "review", "relearning"] as const;
export const SESSION_LENGTHS = ["short", "standard", "long"] as const;
export const STARTING_POINTS = ["none", "basics", "conversational"] as const;
export const CYRILLIC_LEVELS = ["yes", "little", "no"] as const;
/** "Why Russian?" from onboarding, defined with the plan copy in content. */
export { MOTIVATIONS } from "@rooted-ru/content";
export const SESSION_STATUSES = ["active", "completed", "expired"] as const;
export const CARD_PROMPTS = [
  "intro",
  "check",
  "recall",
  "type",
  "listen",
] as const;
export const CARD_SOURCES = ["due", "new", "repeat"] as const;
export const RATINGS = ["again", "hard", "good", "easy"] as const;
export const REVIEW_KINDS = ["answer", "undo"] as const;

/** study-engine WordState as stored in review_log JSON (dates as ISO strings). */
export interface StoredWordState {
  phase: (typeof MEMORY_PHASES)[number];
  stability: number;
  difficulty: number;
  due: string;
  lastReview: string;
  scheduledDays: number;
  learningStep: number;
  reps: number;
  lapses: number;
}

/** The level estimate before an answer that changed it, so undo can restore it. */
export interface StoredLevelBefore {
  estimate: { signals: number; theta: number } | null;
}

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).default(now).notNull();

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

const wordId = () =>
  integer("word_id")
    .notNull()
    .references(() => word.id, { onDelete: "cascade" });

/**
 * Per-learner study settings and the level estimate. Created on the first
 * session start, so a learner who never studies has no row.
 */
export const learnerProfile = sqliteTable("learner_profile", {
  /** Play a word's audio on Intro cards and on reveal (spec §4.6). */
  autoplay: integer("autoplay", { mode: "boolean" }).notNull().default(true),
  /** Days the learner pledged in onboarding ("Commit to 7 days"). */
  commitDays: integer("commit_days"),
  /** Local date (YYYY-MM-DD) the pledge started; day 1 of it. */
  committedOn: text("committed_on"),
  createdAt: createdAt(),
  /** "Can you read Cyrillic?" from onboarding; "no" offers the alphabet. */
  cyrillic: text("cyrillic", { enum: CYRILLIC_LEVELS }),
  /** Finished sessions per day that count as meeting the goal. */
  dailyGoal: integer("daily_goal").notNull().default(1),
  /**
   * The daily email reminder (opt-in): sent at `reminderHour`, the
   * learner's local time, on days with words due and no round yet.
   */
  emailReminders: integer("email_reminders", { mode: "boolean" })
    .notNull()
    .default(false),
  /** When the weights were last fitted (or a fit last kept the defaults). */
  fsrsFittedAt: integer("fsrs_fitted_at", { mode: "timestamp_ms" }),
  /** Reviews the last fit scored. */
  fsrsReviews: integer("fsrs_reviews"),
  /** The learner's switch: schedule with their fitted weights when there are some. */
  fsrsTuned: integer("fsrs_tuned", { mode: "boolean" }).notNull().default(true),
  /**
   * FSRS weights fitted to this learner's own reviews (study-engine
   * fitWeights); null until there are enough reviews to beat the defaults.
   */
  fsrsWeights: text("fsrs_weights", { mode: "json" }).$type<number[]>(),
  /** Level estimate (study-engine LevelEstimate): log of the frontier rank. */
  levelSignals: integer("level_signals").notNull().default(0),
  levelTheta: real("level_theta"),
  /** Listen cards for Solid words (spec §4.2). */
  listenCards: integer("listen_cards", { mode: "boolean" })
    .notNull()
    .default(false),
  motivation: text("motivation", { enum: MOTIVATIONS }),
  /** Set when the learner finishes (or skips) onboarding. */
  onboardedAt: integer("onboarded_at", { mode: "timestamp_ms" }),
  /** Local date (YYYY-MM-DD) of the last email reminder, so a day gets one. */
  remindedOn: text("reminded_on"),
  /** The email reminder's hour, 0 to 23, in the learner's time zone. */
  reminderHour: integer("reminder_hour").notNull().default(18),
  sessionLength: text("session_length", { enum: SESSION_LENGTHS })
    .notNull()
    .default("standard"),
  startingPoint: text("starting_point", { enum: STARTING_POINTS }),
  targetRecall: real("target_recall").notNull().default(0.9),
  /** IANA time zone; days, streaks and session expiry use it. */
  timeZone: text("time_zone").notNull().default("UTC"),
  /** Type cards for Growing words (spec §4.2). */
  typeAnswers: integer("type_answers", { mode: "boolean" })
    .notNull()
    .default(false),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(now)
    .$onUpdate(() => new Date())
    .notNull(),
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
});

/**
 * FSRS state of one word for one learner (study-engine WordState). The row is
 * created by the first answer that rates the word, and deleted again if that
 * answer is undone.
 */
export const userWordState = sqliteTable(
  "user_word_state",
  {
    createdAt: createdAt(),
    difficulty: real("difficulty").notNull(),
    due: integer("due", { mode: "timestamp_ms" }).notNull(),
    engineVersion: text("engine_version").notNull(),
    lapses: integer("lapses").notNull(),
    lastReview: integer("last_review", { mode: "timestamp_ms" }).notNull(),
    learningStep: integer("learning_step").notNull(),
    phase: text("phase", { enum: MEMORY_PHASES }).notNull(),
    reps: integer("reps").notNull(),
    /** Bumped on every write; writes are guarded on the version they read. */
    rowVersion: integer("row_version").notNull().default(1),
    scheduledDays: integer("scheduled_days").notNull(),
    stability: real("stability").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(now)
      .$onUpdate(() => new Date())
      .notNull(),
    userId: userId(),
    wordId: wordId(),
    /**
     * The review_log key of the write that produced this row. The log insert
     * in the same batch reads it back, so a guarded write that matched no row
     * fails the batch instead of passing silently.
     */
    writeKey: text("write_key").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.wordId] }),
    index("user_word_state_due_idx").on(table.userId, table.due),
    index("user_word_state_word_idx").on(table.wordId),
  ]
);

/**
 * One study session ("today's round"). The id is generated by the client, so
 * starting twice with the same id returns the same session, and a learner has
 * at most one active session (partial unique index).
 */
export const studySession = sqliteTable(
  "study_session",
  {
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    engineVersion: text("engine_version").notNull(),
    /** The end of the learner's day when the session started. */
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    id: text("id").primaryKey(),
    length: text("length", { enum: SESSION_LENGTHS }).notNull(),
    /** The learner's local date (YYYY-MM-DD) the session counts towards. */
    localDate: text("local_date").notNull(),
    /** Cards built at the start, plus one reserved Check per new word. */
    plannedCards: integer("planned_cards").notNull(),
    repeatBudget: integer("repeat_budget").notNull(),
    repeatsUsed: integer("repeats_used").notNull().default(0),
    status: text("status", { enum: SESSION_STATUSES })
      .notNull()
      .default("active"),
    userId: userId(),
  },
  (table) => [
    index("study_session_user_idx").on(table.userId, table.createdAt),
    uniqueIndex("study_session_active_idx")
      .on(table.userId)
      .where(sql`${table.status} = 'active'`),
  ]
);

/**
 * A card instance in a session. `seq` identifies the instance (and keys its
 * answers); `sortKey` orders the cards, so an in-session repeat can be slotted
 * between two existing cards. Repeats of a word are new instances.
 */
export const studySessionCard = sqliteTable(
  "study_session_card",
  {
    /** The card that added this one as a repeat, if any. */
    addedBy: integer("added_by"),
    /** Set when the card's current attempt has been answered. */
    answeredAt: integer("answered_at", { mode: "timestamp_ms" }),
    /** The Check follows an Intro answered "I know this". */
    claimedKnown: integer("claimed_known", { mode: "boolean" })
      .notNull()
      .default(false),
    /** Answer options for a Check: word ids, in display order. */
    options: text("options", { mode: "json" }).$type<number[]>(),
    /** A planned follow-up doesn't count against the repeat budget. */
    planned: integer("planned", { mode: "boolean" }).notNull().default(false),
    prompt: text("prompt", { enum: CARD_PROMPTS }).notNull(),
    seq: integer("seq").notNull(),
    sessionId: text("session_id")
      .notNull()
      .references(() => studySession.id, { onDelete: "cascade" }),
    sortKey: real("sort_key").notNull(),
    source: text("source", { enum: CARD_SOURCES }).notNull(),
    wordId: wordId(),
  },
  (table) => [
    primaryKey({ columns: [table.sessionId, table.seq] }),
    index("study_session_card_order_idx").on(table.sessionId, table.sortKey),
  ]
);

/**
 * Append-only log of every study answer and undo. It is the analytics record
 * and the input for re-fitting FSRS: filter out answers that have an undo row.
 *
 * Key: (session, card seq, attempt, kind). Attempt 0 can be undone once, then
 * answered again as attempt 1, which can't be undone. A retried submit hits
 * the key and changes nothing.
 */
export const reviewLog = sqliteTable(
  "review_log",
  {
    /** The prompt-specific answer, e.g. {"prompt":"check","choice":2}. */
    answer: text("answer", { mode: "json" }).$type<Record<string, unknown>>(),
    attempt: integer("attempt").notNull(),
    /** State before the write, as study-engine WordState JSON; null if none. */
    before: text("before", { mode: "json" }).$type<StoredWordState>(),
    createdAt: createdAt(),
    /** Time on the card in milliseconds, for analysis only, never grading. */
    durationMs: integer("duration_ms"),
    /** Days since the last review, null for a word's first rating. */
    elapsedDays: real("elapsed_days"),
    engineVersion: text("engine_version").notNull(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind", { enum: REVIEW_KINDS }).notNull(),
    /** Set only on answers that moved the level estimate. */
    levelBefore: text("level_before", {
      mode: "json",
    }).$type<StoredLevelBefore>(),
    prompt: text("prompt", { enum: CARD_PROMPTS }).notNull(),
    rating: text("rating", { enum: RATINGS }),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }).notNull(),
    seq: integer("seq").notNull(),
    sessionId: text("session_id")
      .notNull()
      .references(() => studySession.id, { onDelete: "cascade" }),
    /** State after the write, as WordState JSON; null if the word has none. */
    state: text("state", { mode: "json" }).$type<StoredWordState>(),
    /**
     * 1 once the user_word_state write this row describes has applied, read
     * back in the same batch by its write key. A guarded write that matched
     * no row reads back null, and NOT NULL then fails the whole batch.
     */
    stateApplied: integer("state_applied").notNull(),
    userId: userId(),
    wordId: wordId(),
  },
  (table) => [
    uniqueIndex("review_log_key_idx").on(
      table.sessionId,
      table.seq,
      table.attempt,
      table.kind
    ),
    index("review_log_user_idx").on(table.userId, table.reviewedAt),
    index("review_log_word_idx").on(table.userId, table.wordId),
  ]
);

/** Words the learner asked to study next ("Study this word", Explore sets). */
export const studyQueue = sqliteTable(
  "study_queue",
  {
    createdAt: createdAt(),
    position: integer("position").notNull(),
    userId: userId(),
    wordId: wordId(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.wordId] }),
    index("study_queue_order_idx").on(table.userId, table.position),
  ]
);

export const WORD_PAUSE_REASONS = ["paused", "known", "today"] as const;

/**
 * Words the learner took out of their rounds: paused (a leech, or not
 * wanted now), already known, or skipped for today. Nothing here changes a
 * word's memory state; removing the row brings the word back as it was.
 */
export const wordPause = sqliteTable(
  "word_pause",
  {
    createdAt: createdAt(),
    reason: text("reason", { enum: WORD_PAUSE_REASONS }).notNull(),
    /** When a "today" pause ends; null pauses last until undone. */
    until: integer("until", { mode: "timestamp_ms" }),
    userId: userId(),
    wordId: wordId(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.wordId] }),
    index("word_pause_recent_idx").on(table.userId, table.createdAt),
  ]
);

/** Words the learner bookmarked ("Saved" on the Words tab). */
export const savedWord = sqliteTable(
  "saved_word",
  {
    createdAt: createdAt(),
    userId: userId(),
    wordId: wordId(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.wordId] }),
    index("saved_word_recent_idx").on(table.userId, table.createdAt),
  ]
);

/** Practice results (matching game, primer). Never read by the scheduler. */
export const practiceLog = sqliteTable(
  "practice_log",
  {
    correct: integer("correct", { mode: "boolean" }).notNull(),
    createdAt: createdAt(),
    durationMs: integer("duration_ms"),
    id: integer("id").primaryKey({ autoIncrement: true }),
    mode: text("mode").notNull(),
    userId: userId(),
    wordId: integer("word_id").references(() => word.id, {
      onDelete: "cascade",
    }),
  },
  (table) => [index("practice_log_user_idx").on(table.userId, table.createdAt)]
);

export const REPORT_REASONS = [
  "meaning",
  "stress",
  "forms",
  "example",
  "audio",
  "other",
] as const;
export const REPORT_STATUSES = ["open", "fixed", "dismissed"] as const;

/**
 * "Report a problem" on word detail (spec §7.5): a learner flags a word for
 * an editor. The admin queue lists open reports and closes them.
 */
export const wordReport = sqliteTable(
  "word_report",
  {
    createdAt: createdAt(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    note: text("note"),
    reason: text("reason", { enum: REPORT_REASONS }).notNull(),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
    status: text("status", { enum: REPORT_STATUSES }).notNull().default("open"),
    userId: userId(),
    wordId: wordId(),
  },
  (table) => [
    index("word_report_status_idx").on(table.status, table.createdAt),
    index("word_report_user_idx").on(table.userId, table.createdAt),
  ]
);
