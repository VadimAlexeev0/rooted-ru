import type { Database } from "@rooted-ru/db";
import { word } from "@rooted-ru/db/schema/content";
import type { StoredWordState } from "@rooted-ru/db/schema/study";
import {
  reviewLog,
  studySession,
  userWordState,
} from "@rooted-ru/db/schema/study";
import {
  deriveStage,
  frontierRank,
  predictRecall,
  recallToday,
} from "@rooted-ru/study-engine";
import type { EngineConfig, Stage, WordState } from "@rooted-ru/study-engine";
import { and, asc, count, eq, gte, inArray } from "drizzle-orm";

import { glossOf } from "../gloss";
import { approvedWord, chunks, notUndone } from "./plan";
import {
  configFor,
  defaultProfile,
  levelOf,
  loadProfile,
  loadWordState,
  toWordState,
} from "./state";
import { computeStreak } from "./streak";
import { addLocalDays, endOfLocalDay, localDate } from "./time";

// The Progress screen (product spec §7.7): recall over time, stages, the
// streak calendar, the level and the week's forecast. All in the learner's
// own time zone, which the client sends.

const DAY_MS = 86_400_000;
const HISTORY_DAYS = 90;
const CALENDAR_DAYS = 16 * 7;
const FORECAST_DAYS = 7;
const STREAK_DAYS = 400;

export type StudiedStage = Exclude<Stage, "new">;

export interface ProgressView {
  date: string;
  recallToday: number;
  studiedWords: number;
  /** Recall at the end of each of the last 90 days, oldest first. */
  recallHistory: { date: string; recall: number }[];
  stages: Record<StudiedStage, number>;
  streak: number;
  /** Finished sessions per day for the last 16 weeks, oldest first. */
  calendar: { date: string; sessions: number }[];
  level: { frontier: number; signals: number } | null;
  /** Reviews due on each of the next seven days; today includes overdue. */
  forecast: { date: string; due: number }[];
}

/** One word's state after each answer, oldest first. */
export interface StateHistory {
  at: Date[];
  states: (WordState | null)[];
}

/**
 * Recall at each instant, replaying each word's answers: a word counts from
 * its first rating, with the state its latest answer before that instant
 * left it in. `instants` must be in ascending order.
 */
export function recallAt(
  histories: Iterable<StateHistory>,
  instants: readonly Date[],
  config: EngineConfig
): number[] {
  const totals = instants.map(() => 0);
  for (const history of histories) {
    let next = 0;
    let current: WordState | null = null;
    for (const [index, instant] of instants.entries()) {
      while (
        next < history.at.length &&
        (history.at[next]?.getTime() ?? 0) <= instant.getTime()
      ) {
        current = history.states[next] ?? null;
        next += 1;
      }
      if (current) {
        totals[index] =
          (totals[index] ?? 0) + predictRecall(current, instant, config);
      }
    }
  }
  return totals;
}

/** Due reviews per local day for the next week, today including overdue. */
export function forecastOf(
  states: readonly WordState[],
  today: string,
  timeZone: string
): ProgressView["forecast"] {
  const days = Array.from({ length: FORECAST_DAYS }, (_, index) => ({
    date: addLocalDays(today, index),
    due: 0,
  }));
  for (const state of states) {
    const due = localDate(state.due, timeZone);
    const slot = due <= today ? days[0] : days.find((d) => d.date === due);
    if (slot) {
      slot.due += 1;
    }
  }
  return days;
}

async function loadHistories(
  db: Database,
  userId: string
): Promise<StateHistory[]> {
  const rows = await db
    .select({
      reviewedAt: reviewLog.reviewedAt,
      state: reviewLog.state,
      wordId: reviewLog.wordId,
    })
    .from(reviewLog)
    .where(
      and(eq(reviewLog.userId, userId), eq(reviewLog.kind, "answer"), notUndone)
    )
    .orderBy(asc(reviewLog.reviewedAt), asc(reviewLog.id));
  const byWord = new Map<number, StateHistory>();
  for (const row of rows) {
    let history = byWord.get(row.wordId);
    if (!history) {
      history = { at: [], states: [] };
      byWord.set(row.wordId, history);
    }
    history.at.push(row.reviewedAt);
    history.states.push(
      row.state ? loadWordState(row.state as StoredWordState) : null
    );
  }
  return [...byWord.values()];
}

export async function progress(
  db: Database,
  userId: string,
  timeZone: string,
  now: Date
): Promise<ProgressView> {
  const stored = await loadProfile(db, userId);
  const profile = { ...(stored ?? defaultProfile(userId)), timeZone };
  const config = configFor(profile);
  const date = localDate(now, timeZone);

  const [stateRows, sessionRows, histories] = await Promise.all([
    db.select().from(userWordState).where(eq(userWordState.userId, userId)),
    db
      .select({ localDate: studySession.localDate, sessions: count() })
      .from(studySession)
      .where(
        and(
          eq(studySession.userId, userId),
          eq(studySession.status, "completed"),
          gte(studySession.localDate, addLocalDays(date, -STREAK_DAYS))
        )
      )
      .groupBy(studySession.localDate),
    loadHistories(db, userId),
  ]);

  const states = stateRows.map(toWordState);
  const stages: ProgressView["stages"] = {
    growing: 0,
    learning: 0,
    rooted: 0,
    solid: 0,
  };
  for (const state of states) {
    const stage = deriveStage(state, config);
    if (stage !== "new") {
      stages[stage] += 1;
    }
  }

  // End of each past day, and now for today.
  const days = Array.from({ length: HISTORY_DAYS }, (_, index) =>
    addLocalDays(date, index - HISTORY_DAYS + 1)
  );
  const instants = days.map((_, index) =>
    index === HISTORY_DAYS - 1
      ? now
      : endOfLocalDay(
          new Date(now.getTime() - (HISTORY_DAYS - 1 - index) * DAY_MS),
          timeZone
        )
  );
  const history = recallAt(histories, instants, config);
  const current = recallToday(states, now, config);

  const perDay = new Map(sessionRows.map((r) => [r.localDate, r.sessions]));
  const level = levelOf(profile, config);

  return {
    calendar: Array.from({ length: CALENDAR_DAYS }, (_, index) => {
      const day = addLocalDays(date, index - CALENDAR_DAYS + 1);
      return { date: day, sessions: perDay.get(day) ?? 0 };
    }),
    date,
    forecast: forecastOf(states, date, timeZone),
    level: level
      ? { frontier: frontierRank(level), signals: level.signals }
      : null,
    recallHistory: days.map((day, index) => ({
      date: day,
      recall: Math.round(
        index === HISTORY_DAYS - 1 ? current : (history[index] ?? 0)
      ),
    })),
    recallToday: Math.round(current),
    stages,
    streak: computeStreak(new Set(perDay.keys()), date),
    studiedWords: states.length,
  };
}

export interface StageWords {
  items: { slug: string; lemma: string; gloss: string | null; due: Date }[];
  total: number;
}

/** The words in one stage, soonest due first ("tapping a stage lists its words"). */
export async function stageWords(
  db: Database,
  userId: string,
  stage: StudiedStage,
  page: { page: number; pageSize: number }
): Promise<StageWords> {
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const config = configFor(profile);
  const rows = await db
    .select()
    .from(userWordState)
    .where(eq(userWordState.userId, userId));
  const matching = rows
    .map((row) => ({
      due: row.due,
      state: toWordState(row),
      wordId: row.wordId,
    }))
    .filter((row) => deriveStage(row.state, config) === stage)
    .toSorted((a, b) => a.due.getTime() - b.due.getTime());
  const slice = matching.slice(
    page.page * page.pageSize,
    (page.page + 1) * page.pageSize
  );
  const ids = slice.map((row) => row.wordId);
  const parts = await Promise.all(
    chunks(ids).map((part) =>
      db
        .select({
          gloss: glossOf(word),
          id: word.id,
          lemma: word.lemma,
          slug: word.slug,
        })
        .from(word)
        .where(and(inArray(word.id, part), approvedWord))
    )
  );
  const words = parts.flat();
  const byId = new Map(words.map((w) => [w.id, w]));
  const items: StageWords["items"] = [];
  for (const row of slice) {
    const found = byId.get(row.wordId);
    if (found) {
      items.push({
        due: row.due,
        gloss: found.gloss,
        lemma: found.lemma,
        slug: found.slug,
      });
    }
  }
  return { items, total: matching.length };
}
