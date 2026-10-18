import { addLocalDays, localDate } from "@rooted-ru/study-engine";

// When a word comes back, said the way a person would: "Due now", "Later
// today", "Tomorrow", a weekday within the week, then a date.

const DAY_MS = 86_400_000;

export function dueLabel(due: Date, now: Date, timeZone: string): string {
  if (due.getTime() <= now.getTime()) {
    return "Due now";
  }
  const day = localDate(due, timeZone);
  const today = localDate(now, timeZone);
  if (day === today) {
    return "Later today";
  }
  if (day === addLocalDays(today, 1)) {
    return "Tomorrow";
  }
  if (due.getTime() - now.getTime() < 6 * DAY_MS) {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      weekday: "long",
    }).format(due);
  }
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone,
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(due);
}
