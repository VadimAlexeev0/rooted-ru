import { addLocalDays } from "./time";

/** One missed day is forgiven at most once in any run of this many days. */
const FORGIVE_EVERY = 7;

/**
 * Consecutive days with a finished session, ending today or yesterday (today
 * isn't over yet). A single missed day is forgiven automatically, at most once
 * a week, so one bad day doesn't erase months (product spec §5.2). Forgiven
 * days keep the streak going but don't add to it.
 */
export function computeStreak(
  studied: ReadonlySet<string>,
  today: string
): number {
  let day = studied.has(today) ? today : addLocalDays(today, -1);
  let streak = 0;
  let lastForgiven: string | null = null;
  for (;;) {
    if (studied.has(day)) {
      streak += 1;
      day = addLocalDays(day, -1);
      continue;
    }
    const before = addLocalDays(day, -1);
    const recentlyForgiven =
      lastForgiven !== null && addLocalDays(day, FORGIVE_EVERY) > lastForgiven;
    if (streak > 0 && studied.has(before) && !recentlyForgiven) {
      lastForgiven = day;
      day = before;
      continue;
    }
    return streak;
  }
}
