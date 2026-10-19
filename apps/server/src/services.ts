import {
  createAuth as createConfiguredAuth,
  pwnedPasswords,
} from "@rooted-ru/auth";
import type { SendEmail } from "@rooted-ru/auth";
import { createDb } from "@rooted-ru/db";
import type { Database } from "@rooted-ru/db";
import { waitUntil } from "cloudflare:workers";

import { ENV } from "./env.server";

// One Drizzle client and one Better Auth instance per D1 binding: building
// them is the costly part of a request, and the binding outlives requests.
const databases = new WeakMap<object, Database>();
const auths = new WeakMap<Database, ReturnType<typeof buildAuth>>();

export function getDb(): Database {
  let database = databases.get(ENV.DB);
  if (!database) {
    database = createDb(ENV);
    databases.set(ENV.DB, database);
  }
  return database;
}

/** Account email through Cloudflare Email Sending, or null when off. */
export function mailer(): SendEmail | null {
  const from = ENV.MAIL_FROM;
  if (!from) {
    return null;
  }
  return async (email) => {
    await ENV.EMAIL.send({
      from: { email: from, name: "Rooted Russian" },
      headers: email.headers,
      html: email.html,
      subject: email.subject,
      text: email.text,
      to: email.to,
    });
  };
}

async function logFailure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    console.error("auth background task failed", error);
  }
}

function buildAuth(database: Database) {
  return createConfiguredAuth(ENV, database, {
    background: (promise) => {
      waitUntil(logFailure(promise));
    },
    checkPassword: pwnedPasswords(),
    sendEmail: mailer() ?? undefined,
  });
}

export function createAuth(database: Database = getDb()) {
  let auth = auths.get(database);
  if (!auth) {
    auth = buildAuth(database);
    auths.set(database, auth);
  }
  return auth;
}
