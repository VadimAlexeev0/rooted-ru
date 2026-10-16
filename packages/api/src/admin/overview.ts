import type { Database } from "@rooted-ru/db";
import { user } from "@rooted-ru/db/schema/auth";
import {
  collection,
  sentence,
  word,
  wordRoot,
} from "@rooted-ru/db/schema/content";
import type { ReviewState } from "@rooted-ru/db/schema/content";
import { reviewLog, wordReport } from "@rooted-ru/db/schema/study";
import {
  and,
  count,
  countDistinct,
  eq,
  gte,
  isNotNull,
  sql,
} from "drizzle-orm";

const DAY_MS = 86_400_000;

type ReviewCounts = Record<ReviewState, number>;

const byReview = (rows: { review: ReviewState; total: number }[]) => {
  const counts: ReviewCounts = { approved: 0, pending: 0, rejected: 0 };
  for (const row of rows) {
    counts[row.review] = row.total;
  }
  return counts;
};

/** The admin home: review queues and learner activity at a glance. */
export async function adminOverview(db: Database, now: Date) {
  const week = new Date(now.getTime() - 7 * DAY_MS);
  const [
    words,
    held,
    sentences,
    rootLinks,
    collections,
    learners,
    active,
    reports,
  ] = await db.batch([
    db
      .select({ review: word.review, total: count() })
      .from(word)
      .groupBy(word.review),
    db
      .select({ total: count() })
      .from(word)
      .where(and(eq(word.review, "pending"), isNotNull(word.heldReason))),
    db
      .select({ review: sentence.review, total: count() })
      .from(sentence)
      .groupBy(sentence.review),
    db
      .select({ review: wordRoot.review, total: count() })
      .from(wordRoot)
      .groupBy(wordRoot.review),
    db
      .select({ review: collection.review, total: count() })
      .from(collection)
      .groupBy(collection.review),
    db
      .select({
        anonymous: count(sql`case when ${user.isAnonymous} then 1 end`),
        total: count(),
      })
      .from(user),
    db
      .select({
        answers: count(),
        learners: countDistinct(reviewLog.userId),
      })
      .from(reviewLog)
      .where(
        and(eq(reviewLog.kind, "answer"), gte(reviewLog.reviewedAt, week))
      ),
    db
      .select({ total: count() })
      .from(wordReport)
      .where(eq(wordReport.status, "open")),
  ]);
  return {
    collections: byReview(collections),
    learners: {
      activeThisWeek: active[0]?.learners ?? 0,
      anonymous: learners[0]?.anonymous ?? 0,
      answersThisWeek: active[0]?.answers ?? 0,
      total: learners[0]?.total ?? 0,
    },
    openReports: reports[0]?.total ?? 0,
    rootLinks: byReview(rootLinks),
    sentences: byReview(sentences),
    words: { ...byReview(words), held: held[0]?.total ?? 0 },
  };
}
