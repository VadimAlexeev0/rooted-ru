import type { Database } from "@rooted-ru/db";
import { word, wordRoot } from "@rooted-ru/db/schema/content";
import {
  reviewLog,
  studyQueue,
  studySession,
  studySessionCard,
  userWordState,
  wordPause,
} from "@rooted-ru/db/schema/study";
import { buildSession, frontierRank } from "@rooted-ru/study-engine";
import type {
  BuiltSession,
  DueWord,
  EngineConfig,
  LevelEstimate,
  NewCandidate,
} from "@rooted-ru/study-engine";
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { glossOf } from "../gloss";
import { OPTION_COUNT, pickOptions } from "./options";
import type { OptionWord } from "./options";
import { configFor, levelOf, toWordState } from "./state";
import type { ProfileRow } from "./state";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
/** D1 allows 100 bound parameters per statement. */
const MAX_PARAMS = 90;
/** Due words loaded per session; more than any session can show. */
const MAX_DUE = 1000;
/** New-word candidates loaded on each side of the learner's frontier. */
const CANDIDATES_ABOVE = 80;
const CANDIDATES_BELOW = 40;
const MAX_QUEUED = 20;
/** A word met but never rated comes back first for this long. */
const MET_DAYS = 60;
/** Recent recall needs this many rated answers, from this many days. */
const RECENT_ANSWERS = 50;
const RECENT_MIN = 10;
const RECENT_DAYS = 14;
/** Distractors come from words within this many frequency ranks. */
const OPTION_RANK_WINDOW = 1500;
const OPTION_POOL = 40;

export const approvedWord = and(
  eq(word.review, "approved"),
  isNull(word.heldReason)
);

/** SQL: the word in `column` isn't paused for this learner at `now`. */
export const notPaused = (userId: string, now: Date, column: SQL | unknown) =>
  sql`not exists (select 1 from ${wordPause} p where p.user_id = ${userId} and p.word_id = ${column} and (p.until is null or p.until > ${now.getTime()}))`;

/** Splits ids into chunks that fit D1's bound-parameter limit. */
export function chunks<T>(items: readonly T[], size = MAX_PARAMS): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

/** An answer that a later undo row cancelled. */
export const notUndone = sql`not exists (select 1 from ${reviewLog} u where u.session_id = ${reviewLog.sessionId} and u.seq = ${reviewLog.seq} and u.attempt = ${reviewLog.attempt} and u.kind = 'undo')`;

/** Share of recent rated answers that weren't Again, or null if too few. */
export async function recentRecall(
  db: Database,
  userId: string,
  now: Date
): Promise<number | null> {
  const rows = await db
    .select({ rating: reviewLog.rating })
    .from(reviewLog)
    .where(
      and(
        eq(reviewLog.userId, userId),
        eq(reviewLog.kind, "answer"),
        sql`${reviewLog.rating} is not null`,
        gte(
          reviewLog.reviewedAt,
          new Date(now.getTime() - RECENT_DAYS * DAY_MS)
        ),
        notUndone
      )
    )
    .orderBy(desc(reviewLog.reviewedAt))
    .limit(RECENT_ANSWERS);
  if (rows.length < RECENT_MIN) {
    return null;
  }
  return rows.filter((row) => row.rating !== "again").length / rows.length;
}

/** Root ids per word, as confusable keys ("root:12"). */
async function rootKeys(
  db: Database,
  wordIds: number[]
): Promise<Map<number, string[]>> {
  const keys = new Map<number, string[]>();
  const parts = chunks(wordIds);
  if (parts.length === 0) {
    return keys;
  }
  const results = await Promise.all(
    parts.map((part) =>
      db
        .select({ rootId: wordRoot.rootId, wordId: wordRoot.wordId })
        .from(wordRoot)
        .where(
          and(inArray(wordRoot.wordId, part), eq(wordRoot.review, "approved"))
        )
    )
  );
  for (const row of results.flat()) {
    const list = keys.get(row.wordId) ?? [];
    list.push(`root:${row.rootId}`);
    keys.set(row.wordId, list);
  }
  return keys;
}

export interface Plan {
  built: BuiltSession;
  config: EngineConfig;
  level: LevelEstimate | null;
}

/** What a round is built from: due words and new-word candidates. */
export interface PlanInputs {
  config: EngineConfig;
  level: LevelEstimate | null;
  dueStates: DueWord[];
  candidates: NewCandidate[];
  recentRecall: number | null;
}

/** How far ahead to look, and how many new words to consider. */
export interface PlanReach {
  /** Words due before now plus this many ms. */
  dueWithinMs?: number;
  above?: number;
  below?: number;
}

/**
 * Loads what a round is built from: words due (within the reach; just the
 * learn-ahead window for a round now), never-answered candidates around
 * the learner's level, and their queued and half-met words.
 */
export async function planInputs(
  db: Database,
  profile: ProfileRow,
  now: Date,
  reach: PlanReach = {}
): Promise<PlanInputs> {
  const { userId } = profile;
  const config = configFor(profile);
  const level = levelOf(profile, config);
  const frontier = level
    ? frontierRank(level)
    : config.level.startingFrontier.none;
  const dueWithinMs =
    reach.dueWithinMs ?? config.session.learnAheadMinutes * MINUTE_MS;
  const unstudied = sql`not exists (select 1 from ${userWordState} s where s.user_id = ${userId} and s.word_id = ${word.id})`;
  const candidate = { frequencyRank: word.frequencyRank, id: word.id };

  const [dueRows, above, below, queued, met] = await db.batch([
    db
      .select(getTableColumns(userWordState))
      .from(userWordState)
      // A word an editor held or rejected is out of rounds, reviews too.
      .innerJoin(word, and(eq(word.id, userWordState.wordId), approvedWord))
      .where(
        and(
          eq(userWordState.userId, userId),
          notPaused(userId, now, userWordState.wordId),
          lt(userWordState.due, new Date(now.getTime() + dueWithinMs + 1))
        )
      )
      .orderBy(asc(userWordState.due))
      .limit(MAX_DUE),
    db
      .select(candidate)
      .from(word)
      .where(
        and(
          approvedWord,
          gte(word.frequencyRank, frontier),
          unstudied,
          notPaused(userId, now, word.id)
        )
      )
      .orderBy(asc(word.frequencyRank), asc(word.id))
      .limit(reach.above ?? CANDIDATES_ABOVE),
    db
      .select(candidate)
      .from(word)
      .where(
        and(
          approvedWord,
          lt(word.frequencyRank, frontier),
          unstudied,
          notPaused(userId, now, word.id)
        )
      )
      .orderBy(desc(word.frequencyRank), asc(word.id))
      .limit(reach.below ?? CANDIDATES_BELOW),
    db
      .select(candidate)
      .from(studyQueue)
      .innerJoin(word, and(eq(word.id, studyQueue.wordId), approvedWord))
      .where(
        and(
          eq(studyQueue.userId, userId),
          unstudied,
          notPaused(userId, now, word.id)
        )
      )
      .orderBy(asc(studyQueue.position))
      .limit(MAX_QUEUED),
    // Met in a round the learner left before rating it: it comes back
    // first, wherever the level estimate has moved since.
    db
      .selectDistinct(candidate)
      .from(studySessionCard)
      .innerJoin(
        studySession,
        and(
          eq(studySession.id, studySessionCard.sessionId),
          eq(studySession.userId, userId),
          gte(
            studySession.createdAt,
            new Date(now.getTime() - MET_DAYS * DAY_MS)
          )
        )
      )
      .innerJoin(word, and(eq(word.id, studySessionCard.wordId), approvedWord))
      .where(
        and(
          eq(studySessionCard.prompt, "intro"),
          isNotNull(studySessionCard.answeredAt),
          unstudied,
          notPaused(userId, now, word.id)
        )
      )
      .orderBy(asc(word.frequencyRank), asc(word.id))
      .limit(MAX_QUEUED),
  ]);
  const recall = await recentRecall(db, userId, now);

  const ids = [
    ...new Set([
      ...dueRows.map((row) => row.wordId),
      ...[...met, ...queued, ...above, ...below].map((row) => row.id),
    ]),
  ];
  const keys = await rootKeys(db, ids);

  const dueStates: DueWord[] = dueRows.map((row) => ({
    confusableKeys: keys.get(row.wordId),
    state: toWordState(row),
    wordId: String(row.wordId),
  }));
  const candidates: NewCandidate[] = [
    ...met.map((row) => ({ ...row, queued: true })),
    ...queued.map((row) => ({ ...row, queued: true })),
    ...above,
    ...below,
  ].map((row) => ({
    confusableKeys: keys.get(row.id),
    frequencyRank: row.frequencyRank,
    queued: "queued" in row,
    wordId: String(row.id),
  }));
  return { candidates, config, dueStates, level, recentRecall: recall };
}

/**
 * Builds a session for the learner without writing anything: due words,
 * never-answered candidates around their level and their queued words go
 * through the engine's `buildSession`.
 */
export async function planSession(
  db: Database,
  profile: ProfileRow,
  now: Date,
  /** Listen and typed cards are Premium extras (spec §8). */
  extras = true
): Promise<Plan> {
  const {
    candidates,
    config,
    dueStates,
    level,
    recentRecall: recall,
  } = await planInputs(db, profile, now);
  const built = buildSession({
    candidates,
    config,
    constraints: {
      length: profile.sessionLength,
      recentRecall: recall,
      variants: {
        listen: extras && profile.listenCards,
        type: extras && profile.typeAnswers,
      },
    },
    dueStates,
    levelEstimate: level,
    now,
  });
  return { built, config, level };
}

/**
 * Multiple-choice options for Check cards, keyed by the caller's card key.
 * Each target gets distractors of the same part of speech near its frequency
 * rank, outside its root family.
 */
export async function buildOptions(
  db: Database,
  targets: { key: string; wordId: number }[]
): Promise<Map<string, number[]>> {
  const options = new Map<string, number[]>();
  const wordIds = [...new Set(targets.map((t) => t.wordId))];
  if (wordIds.length === 0) {
    return options;
  }
  const parts = await Promise.all(
    chunks(wordIds).map((part) =>
      db
        .select({
          bare: word.bare,
          frequencyRank: word.frequencyRank,
          gloss: glossOf(word),
          id: word.id,
          pos: word.pos,
        })
        .from(word)
        .where(inArray(word.id, part))
    )
  );
  const info = parts.flat();
  const byId = new Map(info.map((row) => [row.id, row]));

  type Target = (typeof info)[number];
  const poolQuery = (target: Target, windowed: boolean) =>
    db
      .select({
        bare: word.bare,
        frequencyRank: word.frequencyRank,
        gloss: glossOf(word),
        id: word.id,
      })
      .from(word)
      .where(
        and(
          approvedWord,
          eq(word.pos, target.pos),
          sql`${word.id} != ${target.id}`,
          windowed
            ? gte(word.frequencyRank, target.frequencyRank - OPTION_RANK_WINDOW)
            : undefined,
          windowed
            ? lt(word.frequencyRank, target.frequencyRank + OPTION_RANK_WINDOW)
            : undefined,
          sql`${word.id} not in (select f.word_id from ${wordRoot} o join ${wordRoot} f on f.root_id = o.root_id where o.word_id = ${target.id})`
        )
      )
      .orderBy(sql`abs(${word.frequencyRank} - ${target.frequencyRank})`)
      .limit(OPTION_POOL);

  // Near the target's rank first; a target with too few neighbours (a rare
  // part of speech) then looks across the whole list.
  const pools = new Map<number, OptionWord[]>();
  for (const windowed of [true, false]) {
    const short = info.filter(
      (target) => (pools.get(target.id)?.length ?? 0) < OPTION_COUNT - 1
    );
    const [first, ...rest] = short.map((target) => poolQuery(target, windowed));
    if (!first) {
      break;
    }
    // oxlint-disable-next-line no-await-in-loop -- the second pass needs the first
    const results = await db.batch([first, ...rest]);
    for (const [index, rows] of results.entries()) {
      const target = short[index];
      if (target) {
        pools.set(target.id, rows);
      }
    }
  }

  for (const { key, wordId } of targets) {
    const target = byId.get(wordId);
    if (target) {
      options.set(key, pickOptions(target, pools.get(wordId) ?? [], key));
    }
  }
  return options;
}
