import { pruneExpired } from "@rooted-ru/api/ops";
import { tuneDue } from "@rooted-ru/api/study/tune";

import { backup } from "./backup";
import { ENV } from "./env.server";
import { remindJob } from "./reminders";
import { getDb } from "./services";

// The hourly cron. Each job is bounded so one run stays well inside the
// Worker's CPU limit, and a failing job doesn't stop the rest. The FSRS fit
// is the costly one, so it runs last and a few learners at a time.

const DAILY_HOUR = 3;

const jobs: Record<string, (now: Date) => Promise<unknown>> = {
  /** Learners' data to R2 on Sundays, eight weeks kept. */
  backup: async (now) =>
    now.getUTCDay() === 0 && now.getUTCHours() === DAILY_HOUR
      ? await backup(ENV.DB, ENV.BACKUP_BUCKET, now)
      : null,
  /** Expired sessions, tokens and rate-limit windows, daily. */
  prune: async (now) =>
    now.getUTCHours() === DAILY_HOUR ? await pruneExpired(getDb(), now) : null,
  /** Opted-in learners' daily email, at their chosen local hour. */
  remind: remindJob,
  /** FSRS weights fitted to each learner's own reviews, weekly. */
  tune: (now) => tuneDue(getDb(), now),
};

export async function runCron(now: Date): Promise<void> {
  for (const [name, job] of Object.entries(jobs)) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- jobs run one after another
      const result = await job(now);
      console.log({ cron: name, result });
    } catch (error) {
      console.error({ cron: name, error });
    }
  }
}
