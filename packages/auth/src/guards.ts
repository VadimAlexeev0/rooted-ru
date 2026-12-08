import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";

import type { PasswordCheck } from "./breached-password";
import type { RateLimitRule } from "./rate-limit";

/** The FORBIDDEN message for an admin who hasn't turned on two-factor. */
export const TWO_FACTOR_REQUIRED = "Turn on two-factor sign-in to use admin.";

export const BREACHED_PASSWORD =
  "This password has appeared in a data breach. Choose a different one.";

/** Endpoints that set a password, and the body field that carries it. */
const PASSWORD_FIELDS: Record<string, string> = {
  "/change-password": "newPassword",
  "/reset-password": "newPassword",
  "/sign-up/email": "password",
};

/**
 * Endpoints that email an address from the request body. Their per-IP
 * limits don't stop many addresses flooding one inbox, so each address
 * also gets its own count.
 */
export const EMAIL_LIMITS: Record<string, RateLimitRule> = {
  "/request-password-reset": { max: 3, window: 3600 },
  "/send-verification-email": { max: 3, window: 3600 },
};

/** Counts one request against a rule, as `d1RateLimitStorage` does. */
export type ConsumeLimit = (
  key: string,
  rule: RateLimitRule
) => Promise<{ allowed: boolean; retryAfter: number | null }>;

export interface AuthGuardServices {
  checkPassword?: PasswordCheck;
  consume?: ConsumeLimit;
}

/**
 * Runs before every Better Auth endpoint:
 * - Its admin endpoints (ban, role) need two-factor sign-in on, read from
 *   the database like the admin procedures (packages/api).
 * - An address gets at most a few reset or verification emails an hour.
 * - A new password known from a data breach is refused.
 */
export function authGuards({ checkPassword, consume }: AuthGuardServices = {}) {
  return createAuthMiddleware(async (ctx) => {
    if (ctx.path.startsWith("/admin/")) {
      const current = await getSessionFromCtx(ctx, {
        disableCookieCache: true,
      });
      const user = current?.user as { twoFactorEnabled?: boolean | null };
      if (current && !user.twoFactorEnabled) {
        throw new APIError("FORBIDDEN", {
          code: "TWO_FACTOR_REQUIRED",
          message: TWO_FACTOR_REQUIRED,
        });
      }
      return;
    }
    const emailRule = EMAIL_LIMITS[ctx.path];
    const email: unknown = ctx.body?.email;
    if (consume && emailRule && typeof email === "string") {
      const key = `email:${ctx.path}:${email.trim().toLowerCase()}`;
      const { allowed } = await consume(key, emailRule);
      if (!allowed) {
        throw new APIError("TOO_MANY_REQUESTS", {
          code: "TOO_MANY_EMAILS",
          message: "Too many emails to this address. Try again later.",
        });
      }
    }
    const field = PASSWORD_FIELDS[ctx.path];
    const password: unknown = field ? ctx.body?.[field] : undefined;
    if (
      checkPassword &&
      typeof password === "string" &&
      (await checkPassword(password))
    ) {
      throw new APIError("BAD_REQUEST", {
        code: "PASSWORD_COMPROMISED",
        message: BREACHED_PASSWORD,
      });
    }
  });
}
