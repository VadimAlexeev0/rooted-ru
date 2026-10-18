import { describe, expect, it } from "vitest";

import type { AnswerRecord } from "./learner";
import { struggling } from "./personas";
import { runPersona } from "./run";

/** Share recalled of reviews a day or more apart, from `day` on. */
function laterRecall(answers: readonly AnswerRecord[], day: number): number {
  const reviews = answers.filter(
    (a) => a.day >= day && a.elapsedDays !== null && a.elapsedDays >= 1
  );
  return reviews.filter((a) => a.recalled).length / reviews.length;
}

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
    // A refit brings at-risk reviews forward all at once, so the pile can
    // briefly pass a round's worth.
    expect(Math.max(...days.map((d) => d.overdue))).toBeLessThan(60);
    expect(
      Math.max(...days.slice(7).map((d) => d.maxOverdueDays))
    ).toBeLessThan(5);

    // Once there are enough reviews, the weekly fit learns how fast they
    // forget, and the same learner with the defaults recalls less.
    const fitted = run.fits.filter((f) => f.fit);
    expect(fitted.length).toBeGreaterThan(3);
    const control = await runPersona({
      ...struggling,
      name: "struggling-untuned",
      tune: false,
    });
    const from = (fitted[0]?.day ?? 0) + 7;
    const tuned = laterRecall(run.answers, from);
    const untuned = laterRecall(control.run.answers, from);
    // The run repeats exactly (seeded rounds and refits); tuned recall
    // lands 1.3 points ahead of the defaults.
    expect(tuned).toBeGreaterThan(untuned + 0.01);
  });
});
