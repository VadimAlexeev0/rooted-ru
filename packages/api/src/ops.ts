import type { Database } from "@rooted-ru/db";
import { session, verification } from "@rooted-ru/db/schema/auth";
import { authRateLimit } from "@rooted-ru/db/schema/rate-limit";
import { lt } from "drizzle-orm";

// Housekeeping for the daily cron: rows that only matter until they expire.

const DAY_MS = 86_400_000;

/** Expired sign-ins and tokens, and rate-limit windows long past. */
export async function pruneExpired(db: Database, now: Date) {
  const [sessions, tokens, windows] = await db.batch([
    db.delete(session).where(lt(session.expiresAt, now)),
    db.delete(verification).where(lt(verification.expiresAt, now)),
    // The longest auth window is an hour; a day is plenty.
    db
      .delete(authRateLimit)
      .where(lt(authRateLimit.windowStart, now.getTime() - DAY_MS)),
  ]);
  return {
    sessions: sessions.meta.changes,
    tokens: tokens.meta.changes,
    windows: windows.meta.changes,
  };
}
