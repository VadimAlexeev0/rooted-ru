import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { expo } from "@better-auth/expo";
import type { Database } from "@rooted-ru/db";
import * as schema from "@rooted-ru/db/schema/auth";
import { betterAuth } from "better-auth";
import { getCookies } from "better-auth/cookies";
import { admin, twoFactor } from "better-auth/plugins";

import type { PasswordCheck } from "./breached-password";
import { resetPasswordEmail, verifyEmail } from "./emails";
import type { SendEmail } from "./emails";
import { authGuards } from "./guards";
import { parseOrigins } from "./origins";
import {
  AUTH_RATE_LIMITS,
  DEFAULT_RATE_LIMIT,
  d1RateLimitStorage,
} from "./rate-limit";
import { stripePlugins } from "./stripe";
import type { StripeConfig } from "./stripe";

export type { PasswordCheck } from "./breached-password";
export { pwnedPasswords } from "./breached-password";
export type { OutgoingEmail, SendEmail } from "./emails";
export { BREACHED_PASSWORD, TWO_FACTOR_REQUIRED } from "./guards";

export { parseOrigins } from "./origins";

/** The native app's URL scheme, matching `scheme` in apps/native/app.json. */
export const NATIVE_APP_SCHEME = "rootedrussian";

const DAY_SECONDS = 86_400;
/** How long a session lasts without use. */
export const SESSION_DAYS = 365;
/**
 * How long a signed copy of the session in a cookie stands in for the
 * session lookup. API procedures still check that the session exists
 * (packages/api), so an ended session stops at once.
 */
export const SESSION_CACHE_SECONDS = 5 * 60;

export interface AuthConfig extends StripeConfig {
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  /** Comma-separated allow-list of trusted browser origins. */
  CORS_ORIGIN: string;
}

export interface AuthServices {
  /**
   * Sends account email. Absent on stages without a sending domain: then
   * Better Auth refuses reset and verification requests rather than
   * pretend to send.
   */
  sendEmail?: SendEmail;
  /** Keeps a promise alive after the response (the Worker's waitUntil). */
  background?: (promise: Promise<unknown>) => void;
  /** Spots breached passwords at sign-up and reset. Absent: none refused. */
  checkPassword?: PasswordCheck;
}

export function createAuth(
  env: AuthConfig,
  database: Database,
  services: AuthServices = {}
) {
  const { sendEmail } = services;
  const rateLimitStorage = d1RateLimitStorage(database);
  return betterAuth({
    advanced: {
      // Web and API share one registrable domain on every shared stage, so
      // the session cookie can stay SameSite=Lax.
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: true,
      },
      // Cloudflare sets the caller's address; rate limits key on it.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      // Emails go out after the response, so a reset request answers in the
      // same time whether or not the address has an account.
      ...(services.background
        ? { backgroundTasks: { handler: services.background } }
        : {}),
    },
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(database, {
      provider: "sqlite",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      // A reset signs out every other device, in case the password leaked.
      revokeSessionsOnPasswordReset: true,
      ...(sendEmail
        ? {
            sendResetPassword: async ({ user, url }) => {
              await sendEmail({ to: user.email, ...resetPasswordEmail(url) });
            },
          }
        : {}),
    },
    hooks: {
      before: authGuards({
        checkPassword: services.checkPassword,
        consume: rateLimitStorage.consume,
      }),
    },
    // Verification is asked for but not required: learners can study at
    // once, and a confirmed address is what makes password reset safe.
    ...(sendEmail
      ? {
          emailVerification: {
            autoSignInAfterVerification: true,
            sendOnSignUp: true,
            sendVerificationEmail: async ({ user, url }) => {
              await sendEmail({ to: user.email, ...verifyEmail(url) });
            },
          },
        }
      : {}),
    plugins: [
      expo(),
      admin(),
      // An authenticator code at sign-in, for accounts that turn it on.
      // Admin access requires it; learners aren't offered it.
      twoFactor({ issuer: "Rooted Russian" }),
      // Stripe checkout, portal and webhook on stages with Stripe keys.
      ...stripePlugins(env, database),
    ],
    // Exact per-IP limits on sign-in, sign-up and reset, counted in D1.
    // The Worker's Cloudflare limiter in front is only a coarse flood guard:
    // it is eventually consistent and let ~300 sign-ins a minute through.
    rateLimit: {
      customRules: AUTH_RATE_LIMITS,
      customStorage: rateLimitStorage,
      enabled: true,
      ...DEFAULT_RATE_LIMIT,
    },
    secret: env.BETTER_AUTH_SECRET,
    // Sessions last a year and renew daily while in use, so a daily learner
    // is never asked to sign in again; a learner can end any of them from
    // Settings, Devices.
    session: {
      // API calls read the session from a signed cookie instead of the
      // database, so they can start at once. Procedures still check the
      // session exists (packages/api): reads alongside their work, writes
      // before it, so an ended session stops at once.
      cookieCache: { enabled: true, maxAge: SESSION_CACHE_SECONDS },
      expiresIn: SESSION_DAYS * DAY_SECONDS,
      updateAge: DAY_SECONDS,
    },
    trustedOrigins: [
      ...parseOrigins(env.CORS_ORIGIN),
      `${NATIVE_APP_SCHEME}://`,
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * A Set-Cookie that drops the session cache cookie. The server sends it
 * with a 401 when the cache outlived its session, so the app's next
 * session check goes to the database, finds nothing and signs out.
 */
export function expiredSessionCache(auth: Auth): string {
  const { name, attributes } = getCookies(auth.options).sessionData;
  const parts = [`${name}=`, "Max-Age=0", `Path=${attributes.path ?? "/"}`];
  if (attributes.domain) {
    parts.push(`Domain=${attributes.domain}`);
  }
  if (attributes.secure) {
    parts.push("Secure");
  }
  if (attributes.httpOnly) {
    parts.push("HttpOnly");
  }
  if (attributes.sameSite) {
    parts.push(`SameSite=${attributes.sameSite}`);
  }
  return parts.join("; ");
}
export type Session = Auth["$Infer"]["Session"];
