// Learner-local days. Streaks, daily goals and session expiry all follow the
// learner's own time zone, which the client reports as an IANA name.

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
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

export function isTimeZone(value: string): boolean {
  try {
    formatter(value);
    return true;
  } catch {
    return false;
  }
}

function parts(date: Date, timeZone: string) {
  const out: Record<string, number> = {};
  for (const part of formatter(timeZone).formatToParts(date)) {
    if (part.type !== "literal") {
      out[part.type] = Number(part.value);
    }
  }
  return {
    day: out.day ?? 1,
    hour: out.hour ?? 0,
    minute: out.minute ?? 0,
    month: out.month ?? 1,
    second: out.second ?? 0,
    year: out.year ?? 1970,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The learner's calendar date, as YYYY-MM-DD. */
export function localDate(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** The time zone's offset from UTC at `date`, in milliseconds. */
function offsetMs(date: Date, timeZone: string): number {
  const p = parts(date, timeZone);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** The instant the learner's next calendar day starts. */
export function endOfLocalDay(date: Date, timeZone: string): Date {
  const [year, month, day] = localDate(date, timeZone).split("-").map(Number);
  const midnightUtc = Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + 1);
  // Two passes settle the offset across a DST change at midnight.
  let guess = midnightUtc - offsetMs(new Date(midnightUtc), timeZone);
  guess = midnightUtc - offsetMs(new Date(guess), timeZone);
  return new Date(guess);
}

/** A YYYY-MM-DD date moved by whole days. */
export function addLocalDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const moved = new Date(
    Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days)
  );
  return moved.toISOString().slice(0, 10);
}
