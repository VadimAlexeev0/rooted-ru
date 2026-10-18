import type { Database } from "@rooted-ru/db";
import { word } from "@rooted-ru/db/schema/content";
import {
  reviewLog,
  studyQueue,
  studySession,
  studySessionCard,
  userWordState,
} from "@rooted-ru/db/schema/study";
import { deriveStage, recallToday } from "@rooted-ru/study-engine";
import type { Stage } from "@rooted-ru/study-engine";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  max,
  sql,
} from "drizzle-orm";

import { glossOf } from "../gloss";
import { notFound } from "./errors";
import { approvedWord, notUndone, planSession } from "./plan";
import { SPARK_DAYS, dayInstants, recallHistory } from "./recall-history";
import { settleExpiry } from "./session";
import { configFor, defaultProfile, loadProfile, toWordState } from "./state";
import { computeStreak } from "./streak";
import { addLocalDays, localDate } from "./time";

const DAY_MS = 86_400_000;
/** How far back streaks look; longer streaks are capped here. */
const STREAK_DAYS = 400;
const WATCH_DAYS = 14;
const WATCH_COUNT = 3;
/** Headwords Today shows from the round's deck. */
const DECK_PREVIEW = 6;

/**
 * The round as a deck: its distinct words in order, headwords only. Meanings
 * stay out, since showing them would give reviews away.
 */
export interface Deck {
  words: number;
  preview: { lemma: string; isNew: boolean }[];
}

export interface TodayView {
  date: string;
  /** The running session, for "Continue (8 left)". */
  activeSession: {
    id: string;
    remaining: number;
    total: number;
    deck: Deck;
  } | null;
  /** What Start would build: "12 reviews · 6 new · about 5 min". */
  next: {
    reviews: number;
    learning: number;
    newWords: number;
    estimatedMinutes: number;
    deck: Deck;
    /**
     * Every word due now. More than one round holds means a backlog, e.g.
     * after a break: rounds take the likeliest to be forgotten first.
     */
    waiting: number;
  } | null;
  goal: { target: number; done: number };
  streak: number;
  /** The last seven days, oldest first, for the row of day dots. */
  week: { date: string; studied: boolean }[];
  recallToday: number;
  /** Recall at this time of day for the last 30 days, oldest first. */
  recallHistory: number[];
  studiedWords: number;
  /**
   * The onboarding pledge while it runs: "Day 3 of 7", with the days of it
   * the learner studied. Null once it's over or if they never pledged.
   */
  commitment: { day: number; days: number; studiedDays: number } | null;
  /** Words the learner recently forgot. */
  wordsToWatch: {
    slug: string;
    lemma: string;
    gloss: string | null;
    stage: Stage;
  }[];
}

/** "Day 3 of 7" while the onboarding pledge runs, else null. */
function pledgeProgress(
  profile: { commitDays: number | null; committedOn: string | null },
  date: string,
  studied: ReadonlySet<string>
): TodayView["commitment"] {
  const { commitDays, committedOn } = profile;
  if (!(commitDays && committedOn)) {
    return null;
  }
  const day =
    Math.round(
      (Date.parse(`${date}T00:00:00Z`) -
        Date.parse(`${committedOn}T00:00:00Z`)) /
        DAY_MS
    ) + 1;
  if (day < 1 || day > commitDays) {
    return null;
  }
  let studiedDays = 0;
  for (let offset = 0; offset < day; offset += 1) {
    if (studied.has(addLocalDays(committedOn, offset))) {
      studiedDays += 1;
    }
  }
  return { day, days: commitDays, studiedDays };
}

async function deckOf(
  db: Database,
  cards: readonly { wordId: number; isNew: boolean }[]
): Promise<Deck> {
  const order = new Map<number, boolean>();
  for (const card of cards) {
    if (!order.has(card.wordId)) {
      order.set(card.wordId, card.isNew);
    }
  }
  const ids = [...order.keys()].slice(0, DECK_PREVIEW);
  const rows =
    ids.length > 0
      ? await db
          .select({ id: word.id, lemma: word.lemma })
          .from(word)
          .where(and(inArray(word.id, ids), approvedWord))
      : [];
  const lemmas = new Map(rows.map((row) => [row.id, row.lemma]));
  const preview: Deck["preview"] = [];
  for (const id of ids) {
    const lemma = lemmas.get(id);
    if (lemma) {
      preview.push({ isNew: order.get(id) === true, lemma });
    }
  }
  return { preview, words: order.size };
}

/**
 * Everything the Today screen shows (product spec §7.2). The time zone comes
 * from the client, so a learner who hasn't studied yet still gets their day.
 */
export async function today(
  db: Database,
  userId: string,
  timeZone: string,
  now: Date,
  extras = true
): Promise<TodayView> {
  const stored = await loadProfile(db, userId);
  const profile = { ...(stored ?? defaultProfile(userId)), timeZone };
  const config = configFor(profile);
  const date = localDate(now, timeZone);

  const [[active], dayRows, states, forgotten, changes] = await db.batch([
    db
      .select()
      .from(studySession)
      .where(
        and(eq(studySession.userId, userId), eq(studySession.status, "active"))
      )
      .limit(1),
    db
      .selectDistinct({ localDate: studySession.localDate })
      .from(studySession)
      .where(
        and(
          eq(studySession.userId, userId),
          eq(studySession.status, "completed"),
          gte(studySession.localDate, addLocalDays(date, -STREAK_DAYS))
        )
      ),
    db.select().from(userWordState).where(eq(userWordState.userId, userId)),
    db
      .select({
        gloss: glossOf(word),
        lemma: word.lemma,
        reviewedAt: reviewLog.reviewedAt,
        slug: word.slug,
        wordId: word.id,
      })
      .from(reviewLog)
      .innerJoin(word, and(eq(word.id, reviewLog.wordId), approvedWord))
      .where(
        and(
          eq(reviewLog.userId, userId),
          eq(reviewLog.kind, "answer"),
          eq(reviewLog.rating, "again"),
          gte(
            reviewLog.reviewedAt,
            new Date(now.getTime() - WATCH_DAYS * DAY_MS)
          ),
          notUndone
        )
      )
      .orderBy(desc(reviewLog.reviewedAt))
      .limit(20),
    db
      .select({
        before: reviewLog.before,
        reviewedAt: reviewLog.reviewedAt,
        wordId: reviewLog.wordId,
      })
      .from(reviewLog)
      .where(
        and(
          eq(reviewLog.userId, userId),
          gte(
            reviewLog.reviewedAt,
            new Date(now.getTime() - (SPARK_DAYS + 1) * DAY_MS)
          )
        )
      )
      .orderBy(desc(reviewLog.reviewedAt), desc(reviewLog.id)),
  ]);

  let activeSession: TodayView["activeSession"] = null;
  const running = active ? await settleExpiry(db, active, now) : null;
  if (running?.status === "active") {
    const [totals] = await db
      .select({
        remaining: sql<number>`sum(case when ${studySessionCard.answeredAt} is null then 1 else 0 end)`,
        total: count(),
      })
      .from(studySessionCard)
      .where(eq(studySessionCard.sessionId, running.id));
    const left = await db
      .select({
        source: studySessionCard.source,
        wordId: studySessionCard.wordId,
      })
      .from(studySessionCard)
      .where(
        and(
          eq(studySessionCard.sessionId, running.id),
          isNull(studySessionCard.answeredAt)
        )
      )
      .orderBy(asc(studySessionCard.sortKey));
    activeSession = {
      deck: await deckOf(
        db,
        left.map((card) => ({
          isNew: card.source === "new",
          wordId: card.wordId,
        }))
      ),
      id: running.id,
      remaining: totals?.remaining ?? 0,
      total: totals?.total ?? 0,
    };
  }

  let next: TodayView["next"] = null;
  if (!activeSession) {
    const { built } = await planSession(db, profile, now, extras);
    const { composition } = built;
    next =
      built.cards.length > 0
        ? {
            deck: await deckOf(
              db,
              built.cards.map((card) => ({
                isNew: card.source === "new",
                wordId: Number(card.wordId),
              }))
            ),
            estimatedMinutes: composition.estimatedMinutes,
            learning: composition.learning,
            newWords: composition.newWords,
            reviews: composition.reviews,
            waiting: composition.dueWaiting,
          }
        : null;
  }

  const studied = new Set(dayRows.map((row) => row.localDate));
  const [{ done } = { done: 0 }] = await db
    .select({ done: count() })
    .from(studySession)
    .where(
      and(
        eq(studySession.userId, userId),
        eq(studySession.status, "completed"),
        eq(studySession.localDate, date)
      )
    );

  const stateOf = new Map(states.map((state) => [state.wordId, state]));
  const wordsToWatch: TodayView["wordsToWatch"] = [];
  for (const row of forgotten) {
    if (wordsToWatch.length >= WATCH_COUNT) {
      break;
    }
    if (!wordsToWatch.some((w) => w.slug === row.slug)) {
      const state = stateOf.get(row.wordId);
      wordsToWatch.push({
        gloss: row.gloss,
        lemma: row.lemma,
        slug: row.slug,
        stage: deriveStage(state ? toWordState(state) : null, config),
      });
    }
  }

  const commitment = pledgeProgress(profile, date, studied);

  return {
    activeSession,
    commitment,
    date,
    goal: { done, target: profile.dailyGoal },
    next,
    recallHistory: recallHistory(
      new Map(states.map((state) => [state.wordId, toWordState(state)])),
      changes,
      dayInstants(now, timeZone, SPARK_DAYS),
      config
    ),
    recallToday: Math.round(recallToday(states.map(toWordState), now, config)),
    streak: computeStreak(studied, date),
    studiedWords: states.length,
    week: Array.from({ length: 7 }, (_, index) => {
      const day = addLocalDays(date, index - 6);
      return { date: day, studied: studied.has(day) };
    }),
    wordsToWatch,
  };
}

/**
 * "Study this word": puts an approved word the learner hasn't studied at the
 * end of their queue, so it comes before level-based picks.
 */
export async function queueWord(
  db: Database,
  userId: string,
  wordId: number
): Promise<{ queued: boolean }> {
  const [[found], [state], [last]] = await db.batch([
    db
      .select({ id: word.id })
      .from(word)
      .where(and(eq(word.id, wordId), approvedWord))
      .limit(1),
    db
      .select({ wordId: userWordState.wordId })
      .from(userWordState)
      .where(
        and(eq(userWordState.userId, userId), eq(userWordState.wordId, wordId))
      )
      .limit(1),
    db
      .select({ position: max(studyQueue.position) })
      .from(studyQueue)
      .where(eq(studyQueue.userId, userId)),
  ]);
  if (!found) {
    throw notFound();
  }
  if (state) {
    return { queued: false };
  }
  await db
    .insert(studyQueue)
    .values({ position: (last?.position ?? 0) + 1, userId, wordId })
    .onConflictDoNothing();
  return { queued: true };
}

export async function unqueueWord(
  db: Database,
  userId: string,
  wordId: number
): Promise<{ queued: boolean }> {
  await db
    .delete(studyQueue)
    .where(and(eq(studyQueue.userId, userId), eq(studyQueue.wordId, wordId)));
  return { queued: false };
}
