import { describe, expect, it } from "vitest";

import { lapsed } from "./personas";
import { runPersona } from "./run";

const RETURN_DAY = 35;

describe("lapsed learner over 90 days", () => {
  it("comes back to a bounded round, a fresh streak and a backlog that clears", async () => {
    const { days, problems, run } = await runPersona(lapsed);
    expect(problems).toEqual([]);

    const before = days[RETURN_DAY - 1];
    const back = days[RETURN_DAY];
    // Three weeks away: the streak is gone and restarts with the first round.
    expect(before?.streak).toBe(0);
    expect(back?.streak).toBe(1);
    // A pile of overdue words is waiting.
    expect(before?.overdue).toBeGreaterThan(20);

    // The first round back is no bigger than a normal one, and brings fewer
    // new words than the first fortnight averaged.
    const normal = Math.max(
      ...run.sessions.filter((s) => s.day < 14).map((s) => s.plannedCards)
    );
    const firstBack = run.sessions.find((s) => s.day === RETURN_DAY);
    expect(firstBack?.plannedCards).toBeLessThanOrEqual(normal);
    const earlyNew =
      days.slice(0, 14).reduce((sum, d) => sum + d.newWords, 0) / 14;
    expect(back?.newWords ?? 0).toBeLessThan(earlyNew);

    // Studying daily again, the backlog is gone within two weeks, and after
    // that no word waits past the scheduler's limit (maxWaitDays, 3) plus
    // the day until the next round, even when a weekly refit shortens the
    // learner's intervals and more falls due than a round holds.
    const backAgain = days.slice(RETURN_DAY, RETURN_DAY + 14);
    expect(backAgain.some((d) => d.overdue === 0)).toBe(true);
    const cleared = days.slice(RETURN_DAY + 14);
    expect(Math.max(...cleared.map((d) => d.maxOverdueDays))).toBeLessThan(4);
  });
});
