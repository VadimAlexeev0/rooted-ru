import { progress } from "@rooted-ru/api/study/progress";
import type { ProgressView } from "@rooted-ru/api/study/progress";
import { loadWordState, toWordState } from "@rooted-ru/api/study/state";
import { computeStreak } from "@rooted-ru/api/study/streak";
import { today } from "@rooted-ru/api/study/today";
import type { TodayView } from "@rooted-ru/api/study/today";
import type { Database } from "@rooted-ru/db";
import {
  reviewLog,
  studySession,
  studySessionCard,
  userWordState,
} from "@rooted-ru/db/schema/study";
import { deriveStage, recallToday } from "@rooted-ru/study-engine";
import type { WordState } from "@rooted-ru/study-engine";
import { asc, eq } from "drizzle-orm";

import { DAY_MS, dateIn, shiftDate } from "./clock";
import type { DayContext } from "./learner";
import { describeState, sameHistory, sameState } from "./learner";

// What must hold at the end of every simulated day, read back from the
// database and the learner-facing views (Today, Progress).

export interface DaySnapshot {
  day: number;
  date: string;
  timeZone: string;
  sessions: number;
  completed: number;
  cards: number;
  newWords: number;
  reviews: number;
  /** Share of review answers the learner really recalled. */
  reviewRecall: number | null;
  again: number;
  studiedWords: number;
  stages: ProgressView["stages"];
  /** Words due before today began that are still due. */
  overdue: number;
  /** The longest any word has been waiting, in days. */
  maxOverdueDays: number;
  dueTomorrow: number;
  streak: number;
  goalDone: number;
  recallToday: number;
  frontier: number | null;
  problems: string[];
}

function sum(values: number[]): number {
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return total;
}

type StoredState = Parameters<typeof loadWordState>[0];

const asState = (stored: unknown) =>
  stored ? loadWordState(stored as StoredState) : null;

function stateProblems(wordId: number, state: WordState, at: Date): string[] {
  const out: string[] = [];
  const bad = (what: string) =>
    out.push(`word ${wordId}: ${what} (${describeState(state)})`);
  if (!(Number.isFinite(state.stability) && state.stability > 0)) {
    bad("stability is not positive");
  }
  if (!(state.difficulty >= 1 && state.difficulty <= 10)) {
    bad("difficulty outside 1–10");
  }
  if (state.reps < 1 || state.lapses < 0 || state.lapses > state.reps) {
    bad("reps and lapses don't add up");
  }
  if (state.due.getTime() <= state.lastReview.getTime()) {
    bad("due is not after the last review");
  }
  if (state.lastReview.getTime() > at.getTime()) {
    bad("reviewed in the future");
  }
  if (state.due.getTime() - state.lastReview.getTime() > 400 * DAY_MS) {
    bad("interval longer than the engine's maximum");
  }
  return out;
}

/**
 * The log replays to the stored state: each entry starts from the state the
 * one before left, undos included, and the last one is what's stored. Once
 * weights have been fitted, a refit may have recomputed a word's memory in
 * between, so only its history has to match.
 */
async function logProblems(
  db: Database,
  userId: string,
  stored: Map<number, WordState>,
  refitted: boolean
): Promise<string[]> {
  const same = (a: WordState, b: WordState) =>
    sameState(a, b) || (refitted && sameHistory(a, b));
  const rows = await db
    .select({
      before: reviewLog.before,
      id: reviewLog.id,
      kind: reviewLog.kind,
      rating: reviewLog.rating,
      state: reviewLog.state,
      wordId: reviewLog.wordId,
    })
    .from(reviewLog)
    .where(eq(reviewLog.userId, userId))
    .orderBy(asc(reviewLog.id));
  const last = new Map<number, WordState | null>();
  const out: string[] = [];
  for (const row of rows) {
    const previous = last.get(row.wordId) ?? null;
    const before = asState(row.before);
    const after = asState(row.state);
    const linked =
      before && previous ? same(before, previous) : before === previous;
    if (!linked && out.length < 20) {
      out.push(
        `log ${row.id} for word ${row.wordId} starts from ${describeState(before)}, but the word was ${describeState(previous)}`
      );
    }
    // An unrated answer (an Intro) leaves the word as it was.
    last.set(
      row.wordId,
      row.kind === "answer" && !row.rating ? previous : after
    );
  }
  for (const [wordId, state] of last) {
    const now = stored.get(wordId) ?? null;
    if (!(state && now ? same(state, now) : state === now)) {
      out.push(
        `word ${wordId}: the log ends at ${describeState(state)}, stored ${describeState(now)}`
      );
    }
  }
  for (const wordId of stored.keys()) {
    if (!last.has(wordId)) {
      out.push(`word ${wordId} has a state but no log`);
    }
  }
  return out;
}

async function sessionProblems(
  db: Database,
  userId: string,
  at: Date
): Promise<string[]> {
  const sessions = await db
    .select()
    .from(studySession)
    .where(eq(studySession.userId, userId));
  const out: string[] = [];
  const active = sessions.filter(
    (s) => s.status === "active" && s.expiresAt > at
  );
  if (active.length > 1) {
    out.push(`${active.length} rounds active at once`);
  }
  const cards = await db
    .select({
      answeredAt: studySessionCard.answeredAt,
      planned: studySessionCard.planned,
      prompt: studySessionCard.prompt,
      sessionId: studySessionCard.sessionId,
      source: studySessionCard.source,
      wordId: studySessionCard.wordId,
    })
    .from(studySessionCard)
    .innerJoin(studySession, eq(studySession.id, studySessionCard.sessionId))
    .where(eq(studySession.userId, userId));
  const bySession = Map.groupBy(cards, (card) => card.sessionId);
  for (const session of sessions) {
    const own = bySession.get(session.id) ?? [];
    const unplanned = own.filter(
      (c) => c.source === "repeat" && !c.planned
    ).length;
    if (unplanned !== session.repeatsUsed) {
      out.push(
        `round ${session.id}: ${unplanned} repeats on cards, ${session.repeatsUsed} counted`
      );
    }
    if (session.repeatsUsed > session.repeatBudget) {
      out.push(
        `round ${session.id}: ${session.repeatsUsed} repeats over a budget of ${session.repeatBudget}`
      );
    }
    // A missed "I know this" check reopens the intro (one repeat), and that
    // intro brings its own planned check, beyond the round's plan.
    const reintros = own.filter(
      (c) => c.source === "repeat" && c.prompt === "intro"
    ).length;
    const most = session.plannedCards + session.repeatsUsed + reintros;
    if (
      own.length > most ||
      (session.status === "completed" && own.length !== most)
    ) {
      out.push(
        `round ${session.id}: ${own.length} cards for ${session.plannedCards} planned, ${session.repeatsUsed} repeats and ${reintros} intros again`
      );
    }
    const open = own.filter((c) => c.answeredAt === null).length;
    if (session.status === "completed" && open > 0) {
      out.push(`round ${session.id} is complete with ${open} cards open`);
    }
    if (session.status === "completed" && !session.completedAt) {
      out.push(`round ${session.id} is complete without a time`);
    }
    if (session.status === "active" && open === 0) {
      out.push(
        `round ${session.id} has every card answered but is still active`
      );
    }
    const perWord = Map.groupBy(own, (c) => c.wordId);
    for (const [wordId, list] of perWord) {
      if (list.length > 6) {
        out.push(
          `round ${session.id}: word ${wordId} shown ${list.length} times (${list.map((c) => `${c.prompt}/${c.source}${c.planned ? "" : "+"}`).join(", ")})`
        );
      }
    }
  }
  return out;
}

function viewProblems(
  context: DayContext,
  todayView: TodayView,
  progressView: ProgressView,
  shadow: WordState[]
): string[] {
  const { at, date, run, timeZone } = context;
  const out: string[] = [];
  const completedDates = new Set(
    run.sessions.filter((s) => s.completed).map((s) => s.localDate)
  );
  const doneToday = run.sessions.filter(
    (s) => s.completed && s.localDate === date
  ).length;
  const check = (what: string, got: unknown, expected: unknown) => {
    if (got !== expected) {
      out.push(`${what}: shows ${String(got)}, expected ${String(expected)}`);
    }
  };
  check("Today date", todayView.date, date);
  check("Today goal done", todayView.goal.done, doneToday);
  check("Today streak", todayView.streak, computeStreak(completedDates, date));
  check("Progress streak", progressView.streak, todayView.streak);
  check("Today studied words", todayView.studiedWords, shadow.length);
  check("Progress studied words", progressView.studiedWords, shadow.length);
  check(
    "Today recall",
    todayView.recallToday,
    Math.round(recallToday(shadow, at, run.config))
  );
  check(
    "Today week, today studied",
    todayView.week.at(-1)?.studied,
    completedDates.has(date)
  );
  if (todayView.activeSession && todayView.activeSession.remaining === 0) {
    out.push("Today shows a running round with nothing left");
  }

  const stages = { growing: 0, learning: 0, rooted: 0, solid: 0 };
  for (const state of shadow) {
    const stage = deriveStage(state, run.config);
    if (stage !== "new") {
      stages[stage] += 1;
    }
  }
  for (const stage of Object.keys(stages) as (keyof typeof stages)[]) {
    check(`Progress ${stage}`, progressView.stages[stage], stages[stage]);
  }
  const forecast = Array.from({ length: 7 }, (_, index) =>
    shiftDate(date, index)
  );
  const dueOn = forecast.map(() => 0);
  for (const state of shadow) {
    const due = dateIn(state.due, timeZone);
    const slot = due <= date ? 0 : forecast.indexOf(due);
    if (slot >= 0) {
      dueOn[slot] = (dueOn[slot] ?? 0) + 1;
    }
  }
  for (const [index, entry] of progressView.forecast.entries()) {
    check(`Progress forecast ${entry.date}`, entry.due, dueOn[index]);
  }
  const calendarToday = progressView.calendar.find((d) => d.date === date);
  check("Progress calendar today", calendarToday?.sessions ?? 0, doneToday);
  return out;
}

/** Checks the learner's day and returns what the report shows for it. */
export async function checkDay(
  db: Database,
  context: DayContext
): Promise<DaySnapshot> {
  const { at, date, day, run, timeZone } = context;
  const rows = await db
    .select()
    .from(userWordState)
    .where(eq(userWordState.userId, run.userId));
  const stored = new Map(rows.map((row) => [row.wordId, toWordState(row)]));
  const problems: string[] = [];
  for (const [wordId, state] of stored) {
    problems.push(...stateProblems(wordId, state, at));
    const mine = run.shadow.get(wordId);
    if (!(mine && sameState(mine, state))) {
      problems.push(
        `word ${wordId}: stored ${describeState(state)}, learner expects ${describeState(mine)}`
      );
    }
  }
  for (const wordId of run.shadow.keys()) {
    if (!stored.has(wordId)) {
      problems.push(`word ${wordId} lost its state`);
    }
  }
  problems.push(
    ...(await logProblems(
      db,
      run.userId,
      stored,
      run.fits.some((f) => f.fit)
    )),
    ...(await sessionProblems(db, run.userId, at))
  );

  const [todayView, progressView] = await Promise.all([
    today(db, run.userId, timeZone, at, true),
    progress(db, run.userId, timeZone, at),
  ]);
  const shadow = [...run.shadow.values()];
  problems.push(...viewProblems(context, todayView, progressView, shadow));

  const sessions = run.sessions.filter((s) => s.day === day);
  const answers = run.answers.filter((a) => a.day === day);
  const reviews = answers.filter(
    (a) => a.elapsedDays !== null && a.elapsedDays >= 1
  );
  const startOfDay = new Date(at.getTime() - 23.5 * 3_600_000);
  const overdue = shadow.filter((s) => s.due < startOfDay);
  const tomorrow = shiftDate(date, 1);
  return {
    again: answers.filter((a) => a.rating === "again").length,
    cards: answers.length,
    completed: sessions.filter((s) => s.completed).length,
    date,
    day,
    dueTomorrow: shadow.filter((s) => dateIn(s.due, timeZone) === tomorrow)
      .length,
    frontier: progressView.level?.frontier ?? null,
    goalDone: todayView.goal.done,
    maxOverdueDays: Math.max(
      0,
      ...overdue.map((s) => (at.getTime() - s.due.getTime()) / DAY_MS)
    ),
    newWords: sum(sessions.map((s) => s.newWords)),
    overdue: overdue.length,
    problems,
    recallToday: todayView.recallToday,
    reviewRecall:
      reviews.length > 0
        ? reviews.filter((a) => a.recalled).length / reviews.length
        : null,
    reviews: reviews.length,
    sessions: sessions.length,
    stages: progressView.stages,
    streak: todayView.streak,
    studiedWords: shadow.length,
    timeZone,
  };
}
