import { createAuth as createConfiguredAuth } from "@rooted-ru/auth";
import type { SendEmail } from "@rooted-ru/auth";
import { createDb } from "@rooted-ru/db";
import type { Database } from "@rooted-ru/db";
import { waitUntil } from "cloudflare:workers";

import { ENV } from "./env.server";

export function getDb(): Database {
  return createDb(ENV);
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

export function createAuth(database: Database = getDb()) {
  return createConfiguredAuth(ENV, database, {
    background: (promise) => {
      waitUntil(logFailure(promise));
    },
    sendEmail: mailer() ?? undefined,
  });
}
