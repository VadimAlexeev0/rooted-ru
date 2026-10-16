import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { expo } from "@better-auth/expo";
import type { Database } from "@rooted-ru/db";
import { moveLearnerData } from "@rooted-ru/db/learner";
import * as schema from "@rooted-ru/db/schema/auth";
import { betterAuth } from "better-auth";
import { admin, anonymous } from "better-auth/plugins";

import { parseOrigins } from "./origins";

export { parseOrigins } from "./origins";

/** The native app's URL scheme, matching `scheme` in apps/native/app.json. */
export const NATIVE_APP_SCHEME = "rootedrussian";

const DAY_SECONDS = 86_400;
/** How long a session lasts without use. */
export const SESSION_DAYS = 365;

export interface AuthConfig {
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  /** Comma-separated allow-list of trusted browser origins. */
  CORS_ORIGIN: string;
}

export function createAuth(env: AuthConfig, database: Database) {
  return betterAuth({
    advanced: {
      // Web and API share one registrable domain on every shared stage, so
      // the session cookie can stay SameSite=Lax.
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: true,
      },
    },
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(database, {
      provider: "sqlite",
      schema,
    }),
    emailAndPassword: { enabled: true },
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
    ],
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
