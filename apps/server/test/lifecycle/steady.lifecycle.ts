import { describe, expect, it } from "vitest";

import { steady } from "./personas";
import { runPersona } from "./run";

describe("steady learner over 90 days", () => {
  it("keeps up with reviews near the recall target", async () => {
    const { days, problems, run } = await runPersona(steady);
    expect(problems).toEqual([]);

    // Studying most days, the backlog stays small. One 20-card round can't
    // always take every due word; the riskiest go first, but a word waiting
    // three days jumps the line, so none waits much longer than that.
    const settled = days.slice(7);
    expect(Math.max(...settled.map((d) => d.overdue))).toBeLessThan(30);
    expect(Math.max(...settled.map((d) => d.maxOverdueDays))).toBeLessThan(5);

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
