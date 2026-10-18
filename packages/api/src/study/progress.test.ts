import type { WordState } from "@rooted-ru/study-engine";
import { describe, expect, it } from "vitest";

import { forecastOf } from "./progress";

const DAY = 86_400_000;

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
