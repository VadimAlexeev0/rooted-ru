import { describe, expect, it } from "vitest";

import { dateIn, shiftDate } from "./clock";
import { messy } from "./personas";
import { runPersona } from "./run";

describe("messy learner over 90 days", () => {
  it("survives double taps, undos, midnight, travel and DST", async () => {
    const { problems, run } = await runPersona(messy);
    // Covers the doubled taps (replays, no extra log), undos (state put
    // back, the card reopened) and each round's local date.
    expect(problems).toEqual([]);

    // Rounds started just before midnight close at midnight, and the round
    // after counts toward the new day.
    const expired = run.sessions.filter((s) => s.expired);
    expect(expired.length).toBeGreaterThan(3);
    for (const round of expired) {
      const next = run.sessions[run.sessions.indexOf(round) + 1];
      expect(next?.localDate).toBe(shiftDate(round.localDate, 1));
    }

    // In Tokyo, rounds count toward Tokyo's date.
    const tokyo = run.sessions.filter((s) => s.timeZone === "Asia/Tokyo");
    expect(tokyo.length).toBeGreaterThan(3);
    for (const round of tokyo) {
      expect(round.localDate).toBe(dateIn(round.startedAt, "Asia/Tokyo"));
    }

    // New words met in a round that was left or closed come back later.
    const left = run.sessions.slice(0, -10).flatMap((s) => s.unratedIntros);
    const lost = left.filter((wordId) => !run.shadow.has(wordId));
    expect(lost).toEqual([]);
    expect(run.sessions.some((s) => s.abandoned)).toBe(true);
  });
});
