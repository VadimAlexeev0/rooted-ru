import { describe, expect, it } from "vitest";

import { struggling } from "./personas";
import { runPersona } from "./run";

const average = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length;

describe("struggling learner over 90 days", () => {
  it("slows new words down and keeps forgotten words coming back", async () => {
    const { days, problems, run } = await runPersona(struggling);
    expect(problems).toEqual([]);

    // Forgetting more, they meet fewer new words as reviews pile up.
    const early = average(days.slice(0, 30).map((d) => d.newWords));
    const late = average(days.slice(-30).map((d) => d.newWords));
    expect(late).toBeLessThan(early);

    // Forgotten words are rated Again and come back sooner, not lost.
    const again = run.answers.filter((a) => a.rating === "again");
    expect(again.length).toBeGreaterThan(50);
    const last = days.at(-1);
    expect(last?.studiedWords).toBeGreaterThan(60);
    expect(Math.max(...days.map((d) => d.overdue))).toBeLessThan(30);
    expect(
      Math.max(...days.slice(7).map((d) => d.maxOverdueDays))
    ).toBeLessThan(5);
  });
});
