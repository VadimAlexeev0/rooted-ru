import type { Database } from "@rooted-ru/db";
import { sql } from "drizzle-orm";

/** Better Auth's limiter rule: at most `max` requests per `window` seconds. */
export interface RateLimitRule {
  window: number;
  max: number;
}

/**
 * Per-IP limits on the endpoints worth guessing at. Everything else (session
 * reads, sign-out) falls under a generous default.
 */
export const AUTH_RATE_LIMITS: Record<string, RateLimitRule> = {
  "/request-password-reset": { max: 5, window: 3600 },
  "/reset-password": { max: 10, window: 900 },
  "/send-verification-email": { max: 5, window: 3600 },
  "/sign-in/anonymous": { max: 30, window: 3600 },
  "/sign-in/email": { max: 10, window: 900 },
  "/sign-up/email": { max: 10, window: 3600 },
};

export const DEFAULT_RATE_LIMIT: RateLimitRule = { max: 300, window: 60 };

/**
 * Counts in D1 with one upsert, so the check and the increment are a single
 * atomic step: concurrent requests can't all slip past a stale count.
 */
export function d1RateLimitStorage(database: Database, now = () => Date.now()) {
  return {
    consume: async (key: string, rule: RateLimitRule) => {
      const at = now();
      const expired = at - rule.window * 1000;
      const row = await database.get<{ count: number; window_start: number }>(
        sql`insert into auth_rate_limit (key, count, window_start)
            values (${key}, 1, ${at})
            on conflict (key) do update set
              count = case when window_start <= ${expired} then 1 else count + 1 end,
              window_start = case when window_start <= ${expired} then ${at} else window_start end
            returning count, window_start`
      );
      if (!row || row.count <= rule.max) {
        return { allowed: true, retryAfter: null };
      }
      const retryAfter = Math.ceil(
        (row.window_start + rule.window * 1000 - at) / 1000
      );
      return { allowed: false, retryAfter: Math.max(retryAfter, 1) };
    },
  };
}
