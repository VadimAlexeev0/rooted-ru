import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";

import type { PasswordCheck } from "./breached-password";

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
 * Runs before every Better Auth endpoint:
 * - Its admin endpoints (ban, role) need two-factor sign-in on, read from
 *   the database like the admin procedures (packages/api).
 * - A new password known from a data breach is refused.
 */
export function authGuards(checkPassword?: PasswordCheck) {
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
