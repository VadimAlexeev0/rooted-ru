import { ORPCError } from "@orpc/server";
import type { Database } from "@rooted-ru/db";
import { user } from "@rooted-ru/db/schema/auth";
import {
  learnerProfile,
  reviewLog,
  studySession,
  userWordState,
} from "@rooted-ru/db/schema/study";
import { deriveStage } from "@rooted-ru/study-engine";
import type { Stage } from "@rooted-ru/study-engine";
import { and, count, desc, eq, gte, or, sql } from "drizzle-orm";

import { premiumStatus } from "../billing/entitlement";
import { configFor, defaultProfile, toWordState } from "../study/state";

// Learners overview and detail for admins (plan §4, M8). Role changes and
// bans go through Better Auth's admin plugin; Premium grants live in
// routers/admin.ts.

const DAY_MS = 86_400_000;
const RECENT_SESSIONS = 20;

const wordsStudied = sql<number>`(select count(*) from ${userWordState} s where s.user_id = ${user.id})`;
const lastActive = sql<
  number | null
>`(select max(r.reviewed_at) from ${reviewLog} r where r.user_id = ${user.id})`;

/** Learners, newest first, optionally matching a name or email. */
export async function listLearners(
  db: Database,
  filter: { query?: string; page: number; pageSize: number }
) {
  // "%" and "_" in a search are letters, not wildcards.
  const pattern = filter.query
    ? `%${filter.query.trim().replaceAll(/[\\%_]/gu, (c) => `\\${c}`)}%`
    : null;
  const where = pattern
    ? or(
        sql`${user.email} like ${pattern} escape '\\'`,
        sql`${user.name} like ${pattern} escape '\\'`
      )
    : undefined;
  const [items, totals] = await db.batch([
    db
      .select({
        banned: user.banned,
        createdAt: user.createdAt,
        email: user.email,
        id: user.id,
        lastActive,
        name: user.name,
        role: user.role,
        wordsStudied,
      })
      .from(user)
      .where(where)
      .orderBy(desc(user.createdAt), desc(user.id))
      .limit(filter.pageSize)
      .offset(filter.page * filter.pageSize),
    db.select({ total: count() }).from(user).where(where),
  ]);
  return {
    items: items.map((item) => ({
      ...item,
      lastActive: item.lastActive === null ? null : new Date(item.lastActive),
    })),
    total: totals[0]?.total ?? 0,
  };
}

/** One learner: profile, words by stage, recent activity and sessions. */
export async function getLearner(db: Database, userId: string, now: Date) {
  const [[found], [profile], states, sessions, [recent]] = await db.batch([
    db.select().from(user).where(eq(user.id, userId)).limit(1),
    db
      .select()
      .from(learnerProfile)
      .where(eq(learnerProfile.userId, userId))
      .limit(1),
    db.select().from(userWordState).where(eq(userWordState.userId, userId)),
    db
      .select({
        answered: sql<number>`(select count(*) from ${reviewLog} r where r.session_id = ${studySession.id} and r.kind = 'answer')`,
        createdAt: studySession.createdAt,
        id: studySession.id,
        length: studySession.length,
        localDate: studySession.localDate,
        plannedCards: studySession.plannedCards,
        status: studySession.status,
      })
      .from(studySession)
      .where(eq(studySession.userId, userId))
      .orderBy(desc(studySession.createdAt))
      .limit(RECENT_SESSIONS),
    db
      .select({
        answers: count(),
        rated: sql<number>`coalesce(sum(case when ${reviewLog.rating} is not null then 1 else 0 end), 0)`,
        remembered: sql<number>`coalesce(sum(case when ${reviewLog.rating} in ('hard', 'good', 'easy') then 1 else 0 end), 0)`,
      })
      .from(reviewLog)
      .where(
        and(
          eq(reviewLog.userId, userId),
          eq(reviewLog.kind, "answer"),
          gte(reviewLog.reviewedAt, new Date(now.getTime() - 30 * DAY_MS))
        )
      ),
  ]);
  if (!found) {
    throw new ORPCError("NOT_FOUND");
  }
  const config = configFor(profile ?? defaultProfile(userId));
  const stages: Record<Stage, number> = {
    growing: 0,
    learning: 0,
    new: 0,
    rooted: 0,
    solid: 0,
  };
  let due = 0;
  for (const row of states) {
    stages[deriveStage(toWordState(row), config)] += 1;
    if (row.due <= now) {
      due += 1;
    }
  }
  return {
    due,
    last30Days: {
      answers: recent?.answers ?? 0,
      recall: recent?.rated ? recent.remembered / recent.rated : null,
    },
    premium: await premiumStatus(db, userId, now),
    profile: profile ?? null,
    sessions,
    stages,
    user: {
      banned: found.banned,
      createdAt: found.createdAt,
      email: found.email,
      id: found.id,
      name: found.name,
      role: found.role,
    },
    wordsStudied: states.length,
  };
}
