import {
  sendReminders,
  unsubscribeToken,
  unsubscribeUrl,
  validUnsubscribe,
} from "@rooted-ru/api/study/remind";
import type { OutgoingEmail } from "@rooted-ru/auth";
import { createDb } from "@rooted-ru/db";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { appOrigin } from "../src/reminders";
import { newLearnerId } from "./lifecycle/learner";

// Email reminders (plan step 9): sent at the learner's own hour, only on a
// day with words due and no round yet, once, and switched off by the link.

const db = () => createDb(env);
const DAY_MS = 86_400_000;
const links = {
  api: "http://localhost:3000",
  app: "https://rootedrussian.test",
  secret: env.BETTER_AUTH_SECRET,
};
// 18:00 in London (BST) on a Monday.
const NOW = new Date("2027-06-14T17:00:00Z");

interface Setup {
  verified?: boolean;
  optedIn?: boolean;
  hour?: number;
  due?: number;
  /** Local dates of completed rounds. */
  rounds?: { localDate: string; daysAgo: number }[];
}

async function learner(setup: Setup = {}) {
  const userId = await newLearnerId("remind");
  await env.DB.prepare(
    "insert or ignore into content_source (id, name, url, licence, attribution) values ('enwiktionary', 'Wiktionary', 'https://en.wiktionary.org', 'CC BY-SA 4.0', 'Wiktionary')"
  ).run();
  await env.DB.prepare(
    "insert or ignore into word (slug, lemma, bare, pos, frequency_rank, translit, review, source_id, forms_source_id) values ('remind-test', 'дом', 'дом', 'noun', 950, 'dom', 'approved', 'enwiktionary', 'enwiktionary')"
  ).run();
  const word = await env.DB.prepare(
    "select id from word where slug = 'remind-test'"
  ).first<{ id: number }>();
  const statements = [
    env.DB.prepare("update user set email_verified = ? where id = ?").bind(
      setup.verified ?? true,
      userId
    ),
    env.DB.prepare(
      "insert into learner_profile (user_id, time_zone, email_reminders, reminder_hour) values (?, 'Europe/London', ?, ?) on conflict (user_id) do update set time_zone = excluded.time_zone, email_reminders = excluded.email_reminders, reminder_hour = excluded.reminder_hour"
    ).bind(userId, setup.optedIn ?? true, setup.hour ?? 18),
  ];
  if ((setup.due ?? 1) > 0 && word) {
    statements.push(
      env.DB.prepare(
        "insert into user_word_state (user_id, word_id, difficulty, due, engine_version, lapses, last_review, learning_step, phase, reps, scheduled_days, stability, write_key) values (?, ?, 5, ?, 'test', 0, ?, 0, 'review', 3, 4, 4, 'test')"
      ).bind(
        userId,
        word.id,
        NOW.getTime() - DAY_MS,
        NOW.getTime() - 5 * DAY_MS
      )
    );
  }
  for (const round of setup.rounds ?? [
    { daysAgo: 1, localDate: "2027-06-13" },
  ]) {
    const at = NOW.getTime() - round.daysAgo * DAY_MS;
    statements.push(
      env.DB.prepare(
        "insert into study_session (id, user_id, status, completed_at, engine_version, expires_at, length, local_date, planned_cards, repeat_budget) values (?, ?, 'completed', ?, 'test', ?, 'standard', ?, 10, 3)"
      ).bind(crypto.randomUUID(), userId, at, at, round.localDate)
    );
  }
  await env.DB.batch(statements);
  return userId;
}

/** Sends this hour's reminders and returns who got one. */
async function run(now = NOW) {
  const sent: OutgoingEmail[] = [];
  await sendReminders(
    db(),
    (email) => {
      sent.push(email);
      return Promise.resolve();
    },
    links,
    now
  );
  return sent;
}

async function emailOf(userId: string) {
  const row = await env.DB.prepare("select email from user where id = ?")
    .bind(userId)
    .first<{ email: string }>();
  return row?.email;
}

/** Who this hour's run emailed. */
async function recipients() {
  const sent = await run();
  return sent.map((email) => email.to);
}

describe("reminder emails", () => {
  it("go at the learner's hour when words are due and today isn't done", async () => {
    const address = await emailOf(await learner());
    const sent = await run();
    const email = sent.find((e) => e.to === address);
    expect(email).toBeDefined();
    expect(email?.subject).toMatch(/ready for review/u);
    expect(email?.headers?.["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click"
    );
    expect(email?.text).toContain(`${links.app}/today`);
  });

  it("go once a day, however often the cron runs", async () => {
    const userId = await learner();
    const address = await emailOf(userId);
    const first = await run();
    const again = await run(new Date(NOW.getTime() + 60_000));
    expect(first.filter((e) => e.to === address)).toHaveLength(1);
    expect(again.filter((e) => e.to === address)).toHaveLength(0);
  });

  it("skip a learner who has done today's round, or has nothing due", async () => {
    const done = await learner({
      rounds: [{ daysAgo: 0, localDate: "2027-06-14" }],
    });
    const idle = await learner({ due: 0 });
    const sent = await recipients();
    expect(sent).not.toContain(await emailOf(done));
    expect(sent).not.toContain(await emailOf(idle));
  });

  it("skip the wrong hour, unconfirmed addresses and those who didn't opt in", async () => {
    const early = await learner({ hour: 8 });
    const unverified = await learner({ verified: false });
    const off = await learner({ optedIn: false });
    const sent = await recipients();
    for (const userId of [early, unverified, off]) {
      // oxlint-disable-next-line no-await-in-loop
      expect(sent).not.toContain(await emailOf(userId));
    }
  });

  it("go quiet after a month without a round", async () => {
    const lapsed = await learner({
      rounds: [{ daysAgo: 40, localDate: "2027-05-05" }],
    });
    const sent = await recipients();
    expect(sent).not.toContain(await emailOf(lapsed));
  });
});

describe("the unsubscribe link", () => {
  it("is signed per learner", async () => {
    const token = await unsubscribeToken("secret", "user-a");
    expect(await validUnsubscribe("secret", "user-a", token)).toBe(true);
    expect(await validUnsubscribe("secret", "user-b", token)).toBe(false);
    expect(await validUnsubscribe("other", "user-a", token)).toBe(false);
    expect(await validUnsubscribe("secret", "user-a", "")).toBe(false);
  });

  it("asks first, then turns reminders off on POST", async () => {
    const userId = await learner();
    const url = await unsubscribeUrl(links, userId);
    const page = await exports.default.fetch(url);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Turn them off");
    const reminders = async () => {
      const row = await env.DB.prepare(
        "select email_reminders as on_ from learner_profile where user_id = ?"
      )
        .bind(userId)
        .first<{ on_: number }>();
      return row?.on_;
    };
    expect(await reminders()).toBe(1);

    // Mail providers' one-click unsubscribe.
    const done = await exports.default.fetch(url, {
      body: "List-Unsubscribe=One-Click",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      method: "POST",
    });
    expect(done.status).toBe(200);
    expect(await reminders()).toBe(0);
  });

  it("refuses a tampered link", async () => {
    const userId = await learner();
    const response = await exports.default.fetch(
      `${links.api}/email/unsubscribe?u=${userId}&t=nope`,
      { method: "POST" }
    );
    expect(response.status).toBe(400);
  });

  it("links to the web app's https origin", () => {
    expect(
      appOrigin("http://localhost:3001, https://rootedrussian.com, exp://")
    ).toBe("https://rootedrussian.com");
  });
});
