import { describe, expect, it } from "vitest";

import { addLocalDays, endOfLocalDay, isTimeZone, localDate } from "./time";

describe("local time", () => {
  it("validates IANA zones", () => {
    expect(isTimeZone("Europe/London")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
  });

  it("gives the learner's date", () => {
    const instant = new Date("2026-10-15T23:30:00Z");
    expect(localDate(instant, "UTC")).toBe("2026-10-15");
    expect(localDate(instant, "Europe/Moscow")).toBe("2026-10-16");
    expect(localDate(instant, "America/New_York")).toBe("2026-10-15");
  });

  it("finds the next local midnight", () => {
    const instant = new Date("2026-10-15T12:00:00Z");
    expect(endOfLocalDay(instant, "UTC").toISOString()).toBe(
      "2026-10-16T00:00:00.000Z"
    );
    expect(endOfLocalDay(instant, "Europe/Moscow").toISOString()).toBe(
      "2026-10-15T21:00:00.000Z"
    );
  });

  it("handles a DST change", () => {
    // London leaves summer time at 01:00 UTC on 25 Oct 2026, so midnight
    // starting the 25th is still BST and the one starting the 26th is GMT.
    const instant = new Date("2026-10-24T22:00:00Z");
    expect(endOfLocalDay(instant, "Europe/London").toISOString()).toBe(
      "2026-10-24T23:00:00.000Z"
    );
    const after = new Date("2026-10-25T12:00:00Z");
    expect(endOfLocalDay(after, "Europe/London").toISOString()).toBe(
      "2026-10-26T00:00:00.000Z"
    );
  });

  it("moves dates across months", () => {
    expect(addLocalDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(addLocalDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
