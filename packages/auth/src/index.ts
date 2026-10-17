import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { expo } from "@better-auth/expo";
import type { Database } from "@rooted-ru/db";
import { moveLearnerData } from "@rooted-ru/db/learner";
import * as schema from "@rooted-ru/db/schema/auth";
import { betterAuth } from "better-auth";
import { admin, anonymous } from "better-auth/plugins";

import { resetPasswordEmail, verifyEmail } from "./emails";
import type { SendEmail } from "./emails";
import { parseOrigins } from "./origins";
import {
  AUTH_RATE_LIMITS,
  DEFAULT_RATE_LIMIT,
  d1RateLimitStorage,
} from "./rate-limit";
import { stripePlugins } from "./stripe";
import type { StripeConfig } from "./stripe";

export type { OutgoingEmail, SendEmail } from "./emails";

export { parseOrigins } from "./origins";

/** The native app's URL scheme, matching `scheme` in apps/native/app.json. */
export const NATIVE_APP_SCHEME = "rootedrussian";

const DAY_SECONDS = 86_400;
/** How long a session lasts without use. */
export const SESSION_DAYS = 365;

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
}

export function createAuth(
  env: AuthConfig,
  database: Database,
  services: AuthServices = {}
) {
  const { sendEmail } = services;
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
      // Learners can start without an account. When they sign up or sign in,
      // Better Auth links the anonymous user to the account and then deletes
      // it, so its learning data is moved across first.
      anonymous({
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          await moveLearnerData(
            database,
            anonymousUser.user.id,
            newUser.user.id
          );
        },
      }),
      admin(),
      // Stripe checkout, portal and webhook on stages with Stripe keys.
      ...stripePlugins(env, database),
    ],
    // Exact per-IP limits on sign-in, sign-up and reset, counted in D1.
    // The Worker's Cloudflare limiter in front is only a coarse flood guard:
    // it is eventually consistent and let ~300 sign-ins a minute through.
    rateLimit: {
      customRules: AUTH_RATE_LIMITS,
      customStorage: d1RateLimitStorage(database),
      enabled: true,
      ...DEFAULT_RATE_LIMIT,
    },
    secret: env.BETTER_AUTH_SECRET,
    // A guest has no password to sign back in with, so a lapsed session
    // would strand their progress (spec §7.9: an expired session never
    // wipes it). Sessions last a year and renew daily while in use; a
    // learner can end any of them from Settings, Devices.
    session: {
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
export type Session = Auth["$Infer"]["Session"];
