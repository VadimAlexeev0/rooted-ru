import type { Database } from "@rooted-ru/db";
import { word } from "@rooted-ru/db/schema/content";
import {
  learnerProfile,
  studySession,
  studySessionCard,
} from "@rooted-ru/db/schema/study";
import { and, eq, inArray, isNull, lte } from "drizzle-orm";

import { conflict, isUniqueViolation, notFound } from "./errors";
import { buildOptions, chunks, planSession } from "./plan";
import { defaultProfile, loadProfile } from "./state";
import type { ProfileRow } from "./state";
import { endOfLocalDay, localDate } from "./time";
import { sessionView } from "./view";
import type { SessionRow, SessionView } from "./view";

/** Columns per study_session_card insert row, for chunking under D1's limit. */
const CARD_COLUMNS = 9;

export async function findSession(
  db: Database,
  userId: string,
  sessionId: string
): Promise<SessionRow> {
  const [session] = await db
    .select()
    .from(studySession)
    .where(eq(studySession.id, sessionId))
    .limit(1);
  if (!session || session.userId !== userId) {
    throw notFound();
  }
  return session;
}

/** Marks the session expired if its day is over. Returns the current row. */
export async function settleExpiry(
  db: Database,
  session: SessionRow,
  now: Date
): Promise<SessionRow> {
  if (session.status !== "active" || session.expiresAt > now) {
    return session;
  }
  await db
    .update(studySession)
    .set({ status: "expired" })
    .where(
      and(eq(studySession.id, session.id), eq(studySession.status, "active"))
    );
  return { ...session, status: "expired" };
}

/**
 * Drops cards whose word an editor has since held or rejected, so a resumed
 * round shows only approved content. A round left with nothing to answer
 * is complete.
 */
async function settleHeld(
  db: Database,
  session: SessionRow,
  now: Date
): Promise<SessionRow> {
  if (session.status !== "active") {
    return session;
  }
  const open = await db
    .select({
      heldReason: word.heldReason,
      review: word.review,
      seq: studySessionCard.seq,
    })
    .from(studySessionCard)
    .innerJoin(word, eq(word.id, studySessionCard.wordId))
    .where(
      and(
        eq(studySessionCard.sessionId, session.id),
        isNull(studySessionCard.answeredAt)
      )
    );
  const held = open
    .filter((card) => card.review !== "approved" || card.heldReason !== null)
    .map((card) => card.seq);
  if (held.length === 0) {
    return session;
  }
  const done = held.length === open.length;
  const drop = db
    .update(studySessionCard)
    .set({ answeredAt: now })
    .where(
      and(
        eq(studySessionCard.sessionId, session.id),
        inArray(studySessionCard.seq, held)
      )
    );
  await (done
    ? db.batch([
        drop,
        db
          .update(studySession)
          .set({ completedAt: now, status: "completed" })
          .where(eq(studySession.id, session.id)),
      ])
    : drop);
  return done ? { ...session, completedAt: now, status: "completed" } : session;
}

async function activeSession(
  db: Database,
  userId: string,
  now: Date
): Promise<SessionRow | null> {
  const [active] = await db
    .select()
    .from(studySession)
    .where(
      and(eq(studySession.userId, userId), eq(studySession.status, "active"))
    )
    .limit(1);
  if (!active) {
    return null;
  }
  const settled = await settleExpiry(db, active, now);
  return settled.status === "active" ? settled : null;
}

/** The learner's profile, created on first use, with their time zone kept current. */
async function ensureProfile(
  db: Database,
  userId: string,
  timeZone: string
): Promise<ProfileRow> {
  const existing = await loadProfile(db, userId);
  if (existing) {
    if (existing.timeZone !== timeZone) {
      await db
        .update(learnerProfile)
        .set({ timeZone })
        .where(eq(learnerProfile.userId, userId));
      return { ...existing, timeZone };
    }
    return existing;
  }
  await db
    .insert(learnerProfile)
    .values({ timeZone, userId })
    .onConflictDoNothing();
  return (
    (await loadProfile(db, userId)) ?? { ...defaultProfile(userId), timeZone }
  );
}

export interface StartInput {
  sessionId: string;
  timeZone: string;
}

/**
 * Starts today's session, or returns the one already running. The id comes
 * from the client, so a retried or doubled start returns the same session,
 * and the partial unique index on active sessions means two different ids
 * racing still end with one session.
 */
export async function startSession(
  db: Database,
  userId: string,
  input: StartInput,
  now: Date,
  extras = true
): Promise<SessionView> {
  const [existing] = await db
    .select()
    .from(studySession)
    .where(eq(studySession.id, input.sessionId))
    .limit(1);
  if (existing) {
    if (existing.userId !== userId) {
      throw conflict("session-closed");
    }
    return sessionView(
      db,
      await settleHeld(db, await settleExpiry(db, existing, now), now)
    );
  }

  const profile = await ensureProfile(db, userId, input.timeZone);
  const active = await activeSession(db, userId, now);
  if (active) {
    return sessionView(db, await settleHeld(db, active, now));
  }

  const { built, config } = await planSession(db, profile, now, extras);
  if (built.cards.length === 0) {
    throw conflict("nothing-to-study");
  }
  const checks = built.cards.flatMap((card, index) =>
    card.prompt === "check" || card.prompt === "listen"
      ? [
          {
            key: `${input.sessionId}:${index + 1}`,
            wordId: Number(card.wordId),
          },
        ]
      : []
  );
  const options = await buildOptions(db, checks);
  const cards = built.cards.map((card, index) => {
    const seq = index + 1;
    return {
      options: options.get(`${input.sessionId}:${seq}`) ?? null,
      prompt: card.prompt,
      seq,
      sessionId: input.sessionId,
      sortKey: seq,
      source: card.source,
      wordId: Number(card.wordId),
    };
  });

  const session = {
    createdAt: now,
    engineVersion: config.version,
    expiresAt: endOfLocalDay(now, profile.timeZone),
    id: input.sessionId,
    length: profile.sessionLength,
    localDate: localDate(now, profile.timeZone),
    plannedCards: built.composition.plannedCards,
    repeatBudget: built.composition.repeatBudget,
    userId,
  };
  try {
    await db.batch([
      // Sessions from an earlier day that were never settled.
      db
        .update(studySession)
        .set({ status: "expired" })
        .where(
          and(
            eq(studySession.userId, userId),
            eq(studySession.status, "active"),
            lte(studySession.expiresAt, now)
          )
        ),
      db.insert(studySession).values(session),
      ...chunks(cards, Math.floor(90 / CARD_COLUMNS)).map((part) =>
        db.insert(studySessionCard).values(part)
      ),
    ]);
  } catch (error) {
    if (
      isUniqueViolation(error, "study_session") ||
      isUniqueViolation(error, "study_session_card")
    ) {
      // Another start won the race; return whatever is running now.
      const winner =
        (await activeSession(db, userId, now)) ??
        (await findSession(db, userId, input.sessionId));
      return sessionView(db, winner);
    }
    throw error;
  }
  return sessionView(db, await findSession(db, userId, input.sessionId));
}

/** A session by id, for resuming it. */
export async function getSession(
  db: Database,
  userId: string,
  sessionId: string,
  now: Date
): Promise<SessionView> {
  const session = await findSession(db, userId, sessionId);
  return sessionView(
    db,
    await settleHeld(db, await settleExpiry(db, session, now), now)
  );
}
