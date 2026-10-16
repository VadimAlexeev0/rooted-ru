import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Exact per-IP counters for sign-in, sign-up and password reset (Better
 * Auth's rate limiter; packages/auth/src/rate-limit.ts). Cloudflare's rate
 * limit binding is only a coarse, eventually consistent flood guard in
 * front of this.
 */
export const authRateLimit = sqliteTable("auth_rate_limit", {
  count: integer("count").notNull(),
  /** "<ip>|<path>", as Better Auth builds it. */
  key: text("key").primaryKey(),
  /** When the current window started, in ms since the epoch. */
  windowStart: integer("window_start").notNull(),
});
