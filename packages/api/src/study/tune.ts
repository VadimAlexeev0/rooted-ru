import type { Database } from "@rooted-ru/db";
import {
  learnerProfile,
  reviewLog,
  userWordState,
} from "@rooted-ru/db/schema/study";
import {
  fitWeights,
  MIN_FIT_REVIEWS,
  replayMemory,
  withMemory,
} from "@rooted-ru/study-engine";
import type { FitResult, FitReview } from "@rooted-ru/study-engine";
import { and, asc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { chunks } from "./plan";
import { configFor, loadProfile, toWordState, weightsOf } from "./state";

// Per-learner FSRS weights (plan step 4). Once a learner has about 400
// reviews, a weekly job fits FSRS to their own answers, so a word comes back
// when *they* are about to forget it. Settings shows it and can switch it off.

const DAY_MS = 86_400_000;
/** A fit is redone after a week, if the learner kept studying. */
export const REFIT_DAYS = 7;
/** The most answers a fit replays: the words studied most recently. */
const MAX_FIT_ANSWERS = 6000;

/** Rated answers that still stand (not undone), oldest first per word. */
async function ratedAnswers(db: Database, userId: string) {
  return await db
    .select({
      at: reviewLog.reviewedAt,
      rating: reviewLog.rating,
      wordId: reviewLog.wordId,
    })
    .from(reviewLog)
    .where(
      and(
        eq(reviewLog.userId, userId),
        eq(reviewLog.kind, "answer"),
        isNotNull(reviewLog.rating),
        sql`not exists (select 1 from ${reviewLog} u where u.session_id = ${reviewLog.sessionId} and u.seq = ${reviewLog.seq} and u.attempt = ${reviewLog.attempt} and u.kind = 'undo')`
      )
    )
    .orderBy(asc(reviewLog.wordId), asc(reviewLog.reviewedAt));
}

type AnswerRow = Awaited<ReturnType<typeof ratedAnswers>>[number];

/** Each word's rated answers, oldest first. */
function byWord(rows: readonly AnswerRow[]): Map<number, FitReview[]> {
  const histories = new Map<number, FitReview[]>();
  for (const row of rows) {
    if (!row.rating) {
      continue;
    }
    const history = histories.get(row.wordId) ?? [];
    history.push({ at: row.at, rating: row.rating });
    histories.set(row.wordId, history);
  }
  return histories;
}

const latest = (history: FitReview[]) => history.at(-1)?.at.getTime() ?? 0;

/** Whole word histories, most recently studied first, up to the cap. */
export function recentHistories(
  histories: ReadonlyMap<number, FitReview[]>,
  cap = MAX_FIT_ANSWERS
): FitReview[][] {
  const sorted = [...histories.values()].toSorted(
    (a, b) => latest(b) - latest(a)
  );
  const kept: FitReview[][] = [];
  let total = 0;
  for (const history of sorted) {
    if (total + history.length > cap) {
      break;
    }
    kept.push(history);
    total += history.length;
  }
  return kept;
}

/**
 * Recomputes every word's memory under the weights the learner's rounds now
 * use, since FSRS carries stability forward from review to review: without
 * this, new weights would only show after many more reviews. Reviews come
 * forward when the new memory says so; none is pushed back.
 */
export async function applyWeights(
  db: Database,
  userId: string,
  now: Date,
  histories?: ReadonlyMap<number, FitReview[]>
): Promise<number> {
  const profile = await loadProfile(db, userId);
  if (!profile) {
    return 0;
  }
  const config = configFor(profile);
  const weights = weightsOf(profile);
  const words = histories ?? byWord(await ratedAnswers(db, userId));
  const rows = await db
    .select()
    .from(userWordState)
    .where(eq(userWordState.userId, userId));
  const writes = rows.flatMap((row) => {
    const history = words.get(row.wordId);
    const memory = history ? replayMemory(history, weights) : null;
    if (!memory) {
      return [];
    }
    const next = withMemory(toWordState(row), memory, config, now);
    return [
      db
        .update(userWordState)
        .set({
          difficulty: next.difficulty,
          due: next.due,
          rowVersion: row.rowVersion + 1,
          scheduledDays: next.scheduledDays,
          stability: next.stability,
        })
        .where(
          and(
            eq(userWordState.userId, userId),
            eq(userWordState.wordId, row.wordId),
            // An answer that landed meanwhile wins; its state is current.
            eq(userWordState.rowVersion, row.rowVersion)
          )
        ),
    ];
  });
  for (const batch of chunks(writes, 50)) {
    const [first, ...rest] = batch;
    if (first) {
      // oxlint-disable-next-line no-await-in-loop -- D1 batches stay small
      await db.batch([first, ...rest]);
    }
  }
  return writes.length;
}

/**
 * Fits the learner's weights, stores them and recomputes their words'
 * memory. Keeps the defaults (and says so, by the fit time) when there's
 * too little to go on or the fit doesn't predict their answers better.
 */
export async function tuneLearner(
  db: Database,
  userId: string,
  now: Date
): Promise<FitResult | null> {
  const histories = byWord(await ratedAnswers(db, userId));
  const fit = fitWeights(recentHistories(histories));
  await db
    .update(learnerProfile)
    .set({
      fsrsFittedAt: now,
      ...(fit ? { fsrsReviews: fit.reviews, fsrsWeights: fit.weights } : {}),
    })
    .where(eq(learnerProfile.userId, userId));
  if (fit) {
    await applyWeights(db, userId, now, histories);
  }
  return fit;
}

/** Learners due a fit: enough reviews, and none in the last week. */
export async function learnersToTune(
  db: Database,
  now: Date,
  limit: number
): Promise<string[]> {
  const stale = new Date(now.getTime() - REFIT_DAYS * DAY_MS);
  const rows = await db
    .select({ userId: learnerProfile.userId })
    .from(learnerProfile)
    .where(
      and(
        or(
          isNull(learnerProfile.fsrsFittedAt),
          lt(learnerProfile.fsrsFittedAt, stale)
        ),
        // Answered since the last fit, and enough in all to fit.
        sql`exists (select 1 from ${reviewLog} r where r.user_id = ${learnerProfile.userId} and r.reviewed_at > coalesce(${learnerProfile.fsrsFittedAt}, 0))`,
        sql`(select count(*) from ${reviewLog} r where r.user_id = ${learnerProfile.userId} and r.rating is not null) >= ${MIN_FIT_REVIEWS}`
      )
    )
    .orderBy(asc(learnerProfile.fsrsFittedAt))
    .limit(limit);
  return rows.map((row) => row.userId);
}

/**
 * The hourly cron's share: fits the stalest few learners, one at a time.
 * About a second of CPU each, so ten stay well inside a run's 30 seconds
 * and still reach 1,680 learners a week.
 */
export async function tuneDue(
  db: Database,
  now: Date,
  limit = 10
): Promise<number> {
  const due = await learnersToTune(db, now, limit);
  for (const userId of due) {
    // oxlint-disable-next-line no-await-in-loop -- one fit at a time keeps CPU bounded
    await tuneLearner(db, userId, now);
  }
  return due.length;
}
