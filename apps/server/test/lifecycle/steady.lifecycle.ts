import { describe, expect, it } from "vitest";

import { steady } from "./personas";
import { runPersona } from "./run";

describe("steady learner over 90 days", () => {
  it("keeps up with reviews near the recall target", async () => {
    const { days, problems, run } = await runPersona(steady);
    expect(problems).toEqual([]);

    // Studying most days, the backlog stays bounded and clears. One 20-card
    // round can't always take every due word, and a run of single rounds and
    // skipped days (days 70 to 78 here; the run repeats exactly) builds one
    // up. The riskiest go first, but a word waiting three days jumps the
    // line, so none waits much longer than that, and two-round days clear it.
    const settled = days.slice(7);
    expect(Math.max(...settled.map((d) => d.overdue))).toBeLessThan(80);
    expect(Math.max(...settled.map((d) => d.maxOverdueDays))).toBeLessThan(5);
    expect(days.slice(-5).every((d) => d.overdue === 0)).toBe(true);

    // FSRS aims at 90% recall; a learner whose memory matches its model
    // should land near it on reviews a day or more apart.
    const reviews = run.answers.filter(
      (a) => a.elapsedDays !== null && a.elapsedDays >= 1
    );
    const recalled = reviews.filter((a) => a.recalled).length / reviews.length;
    expect(recalled).toBeGreaterThan(0.8);
    expect(recalled).toBeLessThan(0.97);

    const last = days.at(-1);
    expect(last?.studiedWords).toBeGreaterThan(150);
    expect(last?.stages.solid ?? 0).toBeGreaterThan(0);
    // The level estimate finds roughly where the learner's knowledge ends.
    expect(last?.frontier).toBeGreaterThan(steady.knownFrontier / 3);
    expect(last?.frontier).toBeLessThan(steady.knownFrontier * 3);
  });
});
