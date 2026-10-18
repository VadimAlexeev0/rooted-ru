// Calendar helpers for the lifecycle runs, written apart from the server's
// own (packages/api/src/study/time.ts) so the checks don't grade the server
// against itself.

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string) {
  let found = formatters.get(timeZone);
  if (!found) {
    found = new Intl.DateTimeFormat("en-CA", {
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
      minute: "2-digit",
      month: "2-digit",
      second: "2-digit",
      timeZone,
      year: "numeric",
    });
    formatters.set(timeZone, found);
  }
  return found;
}

function fields(instant: Date, timeZone: string) {
  const out: Record<string, number> = {};
  for (const part of formatter(timeZone).formatToParts(instant)) {
    if (part.type !== "literal") {
      out[part.type] = Number(part.value);
    }
  }
  return out;
}

const pad = (n = 0) => String(n).padStart(2, "0");

/** The calendar date at `instant` in `timeZone`, as YYYY-MM-DD. */
export function dateIn(instant: Date, timeZone: string): string {
  const { day, month, year } = fields(instant, timeZone);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** A YYYY-MM-DD date moved by whole days. */
export function shiftDate(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/**
 * The instant a wall clock in `timeZone` shows `date` at `minutes` past
 * midnight. Minutes past 24 hours run into the next day. In a DST gap the
 * clock jumps ahead, as a phone's would.
 */
export function instantAt(
  date: string,
  minutes: number,
  timeZone: string
): Date {
  const [year = 1970, month = 1, day = 1] = date.split("-").map(Number);
  const wall = Date.UTC(year, month - 1, day) + minutes * MINUTE_MS;
  let guess = wall;
  for (let pass = 0; pass < 3; pass += 1) {
    const f = fields(new Date(guess), timeZone);
    const shown = Date.UTC(
      f.year ?? 1970,
      (f.month ?? 1) - 1,
      f.day ?? 1,
      f.hour ?? 0,
      f.minute ?? 0,
      f.second ?? 0
    );
    guess += wall - shown;
  }
  return new Date(guess);
}
