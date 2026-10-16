import type { Database } from "@rooted-ru/db";
import { user } from "@rooted-ru/db/schema/auth";
import { word } from "@rooted-ru/db/schema/content";
import { wordReport } from "@rooted-ru/db/schema/study";
import type { REPORT_STATUSES } from "@rooted-ru/db/schema/study";
import { count, desc, eq } from "drizzle-orm";

import { glossOf } from "../gloss";

export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Learner reports, newest first, with the word and who sent them. */
export async function listReports(
  db: Database,
  input: { status: ReportStatus; page: number; pageSize: number }
) {
  const [rows, [total]] = await db.batch([
    db
      .select({
        createdAt: wordReport.createdAt,
        gloss: glossOf(word),
        id: wordReport.id,
        lemma: word.lemma,
        note: wordReport.note,
        reason: wordReport.reason,
        reporter: user.name,
        reporterAnonymous: user.isAnonymous,
        resolvedAt: wordReport.resolvedAt,
        slug: word.slug,
        status: wordReport.status,
        wordId: wordReport.wordId,
      })
      .from(wordReport)
      .innerJoin(word, eq(word.id, wordReport.wordId))
      .innerJoin(user, eq(user.id, wordReport.userId))
      .where(eq(wordReport.status, input.status))
      .orderBy(desc(wordReport.createdAt), desc(wordReport.id))
      .limit(input.pageSize)
      .offset(input.page * input.pageSize),
    db
      .select({ total: count() })
      .from(wordReport)
      .where(eq(wordReport.status, input.status)),
  ]);
  return { rows, total: total?.total ?? 0 };
}

/** Closes a report as fixed or dismissed, or reopens it. */
export async function resolveReport(
  db: Database,
  id: number,
  status: ReportStatus,
  now: Date
) {
  await db
    .update(wordReport)
    .set({ resolvedAt: status === "open" ? null : now, status })
    .where(eq(wordReport.id, id));
  return { id, status };
}
