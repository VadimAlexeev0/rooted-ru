import { default_w, FSRSAlgorithm } from "ts-fsrs";
import type { FSRSState } from "ts-fsrs";
import { describe, expect, it } from "vitest";

import { fitWeights } from "./fit";
import type { FitReview } from "./fit";

const DAY_MS = 86_400_000;

/** A seeded generator, so the simulated learner is the same every run. */
const seeded = (seed: number) => {
  let value = seed;
  return () => {
    value = (value * 48_271) % 2_147_483_647;
    return value / 2_147_483_647;
  };
};

/**
 * A learner whose memory lasts `factor` times what the default weights
 * expect, studied on the default schedule at 90% target recall.
 */
function simulate(factor: number, words: number, seed: number) {
  const model = new FSRSAlgorithm({ enable_short_term: true });
  const random = seeded(seed);
  const start = Date.UTC(2027, 0, 1);
  const histories: FitReview[][] = [];
  for (let word = 0; word < words; word += 1) {
    const history: FitReview[] = [];
    let at = start + (word % 30) * DAY_MS;
    let state: FSRSState | null = null;
    while (at < start + 180 * DAY_MS) {
      let rating: FitReview["rating"] = "good";
      let t = 0;
      if (state) {
        t = Math.max(1, Math.round(model.next_interval(state.stability, 0)));
        at += t * DAY_MS;
        const recall = model.forgetting_curve(t, state.stability * factor);
        rating = random() < recall ? "good" : "again";
      }
      history.push({ at: new Date(at), rating });
      state = model.next_state(state, t, rating === "good" ? 3 : 1);
    }
    histories.push(history);
  }
  return histories;
}

describe("fitWeights", () => {
  it("leaves too few reviews on the defaults", () => {
    expect(fitWeights(simulate(1, 20, 3))).toBeNull();
  });

  it("learns that a learner forgets faster, and predicts their recall", () => {
    const histories = simulate(0.45, 160, 5);
    const fit = fitWeights(histories);
    expect(fit).not.toBeNull();
    if (!fit) {
      return;
    }
    expect(fit.lossAfter).toBeLessThan(fit.lossBefore);
    expect(Math.abs(fit.predictedRecall - fit.actualRecall)).toBeLessThan(0.03);
    // After a first "good", the fitted memory is shorter than the default.
    const fitted = new FSRSAlgorithm({
      enable_short_term: true,
      w: fit.weights,
    });
    const standard = new FSRSAlgorithm({ enable_short_term: true });
    expect(fitted.init_stability(3)).toBeLessThan(standard.init_stability(3));
  });

  it("stays near the defaults for a learner who matches them", () => {
    const fit = fitWeights(simulate(1, 160, 9));
    const weights = fit?.weights ?? [...default_w];
    for (const [index, value] of weights.entries()) {
      const base = default_w[index] ?? 0;
      expect(Math.abs(value - base)).toBeLessThanOrEqual(
        Math.max(Math.abs(base), 0.1)
      );
    }
  });
});
