import { describe, expect, it } from "vitest";

import { defaultConfig } from "./config";
import { withMemory } from "./fsrs";
import type { WordState } from "./fsrs";

const DAY_MS = 86_400_000;

describe("withMemory", () => {
  it("brings a review forward to the same day every time", () => {
    const now = new Date("2027-06-20T08:00:00Z");
    const state: WordState = {
      difficulty: 5,
      due: new Date(now.getTime() + 30 * DAY_MS),
      lapses: 1,
      lastReview: new Date(now.getTime() - 2 * DAY_MS),
      learningStep: 0,
      phase: "review",
      reps: 6,
      scheduledDays: 32,
      stability: 30,
    };
    const memory = { difficulty: 6.5, stability: 12 };
    // A fresh config each time, as a refit loads one: its scheduler has
    // never reviewed a word, so nothing else seeds the fuzz.
    const dues = Array.from({ length: 5 }, () =>
      withMemory(state, memory, { ...defaultConfig }, now).due.getTime()
    );
    expect(new Set(dues).size).toBe(1);
    expect(dues[0]).toBeLessThan(state.due.getTime());
  });
});
