import { reminderEmail } from "@rooted-ru/auth/emails";
import type { SendEmail } from "@rooted-ru/auth/emails";
import type { Database } from "@rooted-ru/db";
import { user } from "@rooted-ru/db/schema/auth";
import {
  learnerProfile,
  studySession,
  userWordState,
} from "@rooted-ru/db/schema/study";
import { and, count, eq, gt, inArray, lte, or, sql } from "drizzle-orm";

import { chunks } from "./plan";
import { localDate } from "./time";

// The opt-in daily email (plan step 9). The hourly cron sends it at each
// learner's chosen local hour, only on a day with words due and no round
// finished yet, and only to a confirmed address. A month without a round
// and it stops, so a lapsed learner isn't nagged into marking it spam.

const DAY_MS = 86_400_000;
/** No round for this long and reminders go quiet until the next one. */
const QUIET_AFTER_DAYS = 30;
/** Emails one cron run sends at most; the rest wait an hour. */
const MAX_PER_RUN = 300;

export interface ReminderLinks {
  /** The web app, for "Start my round" and Settings. */
  app: string;
  /** The API, which serves the unsubscribe endpoint. */
  api: string;
  /** Signs unsubscribe links (the auth secret). */
  secret: string;
}

const encoder = new TextEncoder();

const base64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCodePoint(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");

const hmacKey = (secret: string) =>
  crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign", "verify"]
  );

const signed = (userId: string) => encoder.encode(`unsubscribe:${userId}`);

/** The token that lets a link turn one learner's reminders off. */
export async function unsubscribeToken(
  secret: string,
  userId: string
): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    signed(userId)
  );
  return base64url(signature);
}

function fromBase64url(text: string): Uint8Array | null {
  try {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    return Uint8Array.from(binary, (char) => char.codePointAt(0) ?? 0);
  } catch {
    return null;
  }
}

/** Whether `token` is the one `unsubscribeToken` gives for `userId`. */
export async function validUnsubscribe(
  secret: string,
  userId: string,
  token: string
): Promise<boolean> {
  const signature = fromBase64url(token);
  if (!signature?.length) {
    return false;
  }
  // verify compares in constant time.
  return await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret),
    signature,
    signed(userId)
  );
}

/** Turns the learner's email reminders off. */
export async function unsubscribe(db: Database, userId: string) {
  await db
    .update(learnerProfile)
    .set({ emailReminders: false })
    .where(eq(learnerProfile.userId, userId));
}

export async function unsubscribeUrl(links: ReminderLinks, userId: string) {
  const token = await unsubscribeToken(links.secret, userId);
  const query = new URLSearchParams({ t: token, u: userId });
  return `${links.api}/email/unsubscribe?${query}`;
}

interface Candidate {
  userId: string;
  email: string;
  name: string;
  today: string;
}

/** Opted-in learners whose chosen hour it is now, not yet reminded today. */
async function atTheirHour(db: Database, now: Date): Promise<Candidate[]> {
  const rows = await db
    .select({
      email: user.email,
      hour: learnerProfile.reminderHour,
      name: user.name,
      remindedOn: learnerProfile.remindedOn,
      timeZone: learnerProfile.timeZone,
      userId: learnerProfile.userId,
    })
    .from(learnerProfile)
    .innerJoin(user, eq(user.id, learnerProfile.userId))
    .where(
      and(
        eq(learnerProfile.emailReminders, true),
        eq(user.emailVerified, true),
        or(sql`${user.banned} is null`, eq(user.banned, false))
      )
    );
  return rows.flatMap((row) => {
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        hourCycle: "h23",
        timeZone: row.timeZone,
      }).format(now)
    );
    const today = localDate(now, row.timeZone);
    return hour === row.hour && row.remindedOn !== today
      ? [{ email: row.email, name: row.name, today, userId: row.userId }]
      : [];
  });
}

/** Of `candidates`, those with words due, no round today and a recent one. */
async function needingANudge(
  db: Database,
  candidates: Candidate[],
  now: Date
): Promise<(Candidate & { due: number })[]> {
  const out: (Candidate & { due: number })[] = [];
  for (const part of chunks(candidates, 90)) {
    const ids = part.map((c) => c.userId);
    // oxlint-disable-next-line no-await-in-loop -- D1 limits bound parameters
    const [due, rounds] = await db.batch([
      db
        .select({ due: count(), userId: userWordState.userId })
        .from(userWordState)
        .where(
          and(inArray(userWordState.userId, ids), lte(userWordState.due, now))
        )
        .groupBy(userWordState.userId),
      db
        .select({
          localDate: studySession.localDate,
          userId: studySession.userId,
        })
        .from(studySession)
        .where(
          and(
            inArray(studySession.userId, ids),
            eq(studySession.status, "completed"),
            gt(
              studySession.completedAt,
              new Date(now.getTime() - QUIET_AFTER_DAYS * DAY_MS)
            )
          )
        ),
    ]);
    const dueBy = new Map(due.map((row) => [row.userId, row.due]));
    for (const candidate of part) {
      const theirs = rounds.filter((r) => r.userId === candidate.userId);
      const dueNow = dueBy.get(candidate.userId) ?? 0;
      const doneToday = theirs.some((r) => r.localDate === candidate.today);
      if (dueNow > 0 && theirs.length > 0 && !doneToday) {
        out.push({ ...candidate, due: dueNow });
      }
    }
  }
  return out;
}

/** The cron's share: this hour's reminders. Returns how many were sent. */
export async function sendReminders(
  db: Database,
  send: SendEmail,
  links: ReminderLinks,
  now: Date
): Promise<number> {
  const candidates = await atTheirHour(db, now);
  const nudges = await needingANudge(db, candidates, now);
  const learners = nudges.slice(0, MAX_PER_RUN);
  let sent = 0;
  for (const learner of learners) {
    // Claimed first, so a retried run never sends a second one today.
    // oxlint-disable-next-line no-await-in-loop -- one email at a time
    const claim = await db
      .update(learnerProfile)
      .set({ remindedOn: learner.today })
      .where(
        and(
          eq(learnerProfile.userId, learner.userId),
          or(
            sql`${learnerProfile.remindedOn} is null`,
            sql`${learnerProfile.remindedOn} <> ${learner.today}`
          )
        )
      );
    if (claim.meta.changes === 0) {
      continue;
    }
    try {
      // oxlint-disable-next-line no-await-in-loop
      const url = await unsubscribeUrl(links, learner.userId);
      // oxlint-disable-next-line no-await-in-loop
      await send({
        to: learner.email,
        ...reminderEmail({
          due: learner.due,
          name: learner.name.trim() || null,
          settingsUrl: `${links.app}/settings`,
          todayUrl: `${links.app}/today`,
          unsubscribeUrl: url,
        }),
      });
      sent += 1;
    } catch (error) {
      // Today's is lost; tomorrow's goes as usual.
      console.error({ error, reminder: learner.userId });
    }
  }
  return sent;
}
