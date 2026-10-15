import { createConfig } from "@rooted-ru/study-engine";
import type { WordState } from "@rooted-ru/study-engine";
import { describe, expect, it } from "vitest";

import { forecastOf, recallAt } from "./progress";

const config = createConfig();
const DAY = 86_400_000;
const t0 = new Date("2026-10-01T12:00:00Z");

const state = (
  lastReview: Date,
  stability: number,
  dueDays = 1
): WordState => ({
  difficulty: 5,
  due: new Date(lastReview.getTime() + dueDays * DAY),
  lapses: 0,
  lastReview,
  learningStep: 0,
  phase: "review",
  reps: 1,
  scheduledDays: dueDays,
  stability,
});

describe("recallAt", () => {
  it("counts a word only from its first answer", () => {
    const history = { at: [t0], states: [state(t0, 10)] };
    const [before, at, later] = recallAt(
      [history],
      [new Date(t0.getTime() - DAY), t0, new Date(t0.getTime() + 5 * DAY)],
      config
    );
    expect(before).toBe(0);
    expect(at).toBeCloseTo(1, 5);
    expect(later).toBeGreaterThan(0.5);
    expect(later).toBeLessThan(1);
  });

  it("uses the latest answer before each instant", () => {
    const second = new Date(t0.getTime() + 3 * DAY);
    const history = {
      at: [t0, second],
      states: [state(t0, 1), state(second, 30)],
    };
    const [beforeSecond, afterSecond] = recallAt(
      [history],
      [new Date(second.getTime() - 1), new Date(second.getTime() + DAY)],
      config
    );
    expect(afterSecond).toBeGreaterThan(beforeSecond ?? 1);
  });

  it("drops a word whose answer removed its state", () => {
    const history = { at: [t0], states: [null] };
    expect(recallAt([history], [new Date(t0.getTime() + DAY)], config)).toEqual(
      [0]
    );
  });
});

describe("forecastOf", () => {
  it("puts overdue reviews on today and the rest on their day", () => {
    const now = new Date("2026-10-15T09:00:00Z");
    const states = [
      state(new Date(now.getTime() - 10 * DAY), 3, 2),
      state(now, 3, 2),
      state(now, 30, 30),
    ];
    const days = forecastOf(states, "2026-10-15", "Europe/London");
    expect(days.map((d) => d.due)).toEqual([1, 0, 1, 0, 0, 0, 0]);
    expect(days[0]?.date).toBe("2026-10-15");
  });
});
