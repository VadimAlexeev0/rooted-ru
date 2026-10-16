import { ORPCError } from "@orpc/server";
import type { Database } from "@rooted-ru/db";
import { word } from "@rooted-ru/db/schema/content";
import { wordReport } from "@rooted-ru/db/schema/study";
import type { REPORT_REASONS } from "@rooted-ru/db/schema/study";
import { and, count, eq, gte } from "drizzle-orm";

const DAY_MS = 86_400_000;
/** Reports one learner can send a day; plenty for real problems. */
export const REPORTS_PER_DAY = 20;

export type ReportReason = (typeof REPORT_REASONS)[number];

/**
 * "Report a problem" (spec §7.5): files a report on an approved word for
 * the admin queue. A learner's second report on the same word while the
 * first is open replaces its note rather than adding a duplicate.
 */
export async function reportWord(
  db: Database,
  userId: string,
  input: { wordId: number; reason: ReportReason; note?: string },
  now: Date
): Promise<{ id: number }> {
  const since = new Date(now.getTime() - DAY_MS);
  const [[target], [recent], [open]] = await db.batch([
    db
      .select({ id: word.id })
      .from(word)
      .where(and(eq(word.id, input.wordId), eq(word.review, "approved")))
      .limit(1),
    db
      .select({ total: count() })
      .from(wordReport)
      .where(
        and(eq(wordReport.userId, userId), gte(wordReport.createdAt, since))
      ),
    db
      .select({ id: wordReport.id })
      .from(wordReport)
      .where(
        and(
          eq(wordReport.userId, userId),
          eq(wordReport.wordId, input.wordId),
          eq(wordReport.status, "open")
        )
      )
      .limit(1),
  ]);
  if (!target) {
    throw new ORPCError("NOT_FOUND");
  }
  const note = input.note?.trim() || null;
  if (open) {
    await db
      .update(wordReport)
      .set({ note, reason: input.reason })
      .where(eq(wordReport.id, open.id));
    return { id: open.id };
  }
  if ((recent?.total ?? 0) >= REPORTS_PER_DAY) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message:
        "That's a lot of reports for one day. Thank you! Try again tomorrow.",
    });
  }
  const [created] = await db
    .insert(wordReport)
    .values({ note, reason: input.reason, userId, wordId: input.wordId })
    .returning({ id: wordReport.id });
  if (!created) {
    throw new ORPCError("INTERNAL_SERVER_ERROR");
  }
  return created;
}
