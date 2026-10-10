import { describe, expect, it } from "vitest";

import { defaultConfig } from "./config";
import type { WordState } from "./fsrs";
import { deriveStage } from "./stage";

const state = (overrides: Partial<WordState>): WordState => ({
  difficulty: 5,
  due: new Date("2026-03-01T00:00:00Z"),
  lapses: 0,
  lastReview: new Date("2026-02-01T00:00:00Z"),
  learningStep: 0,
  phase: "review",
  reps: 3,
  scheduledDays: 1,
  stability: 1,
  ...overrides,
});

describe("deriveStage", () => {
  it.each([
    ["new", null],
    ["learning", state({ phase: "learning" })],
    ["learning", state({ phase: "relearning", stability: 100 })],
    ["growing", state({ stability: 6.9 })],
    ["solid", state({ stability: 7 })],
    ["solid", state({ stability: 60 })],
    ["rooted", state({ stability: 60.1 })],
  ] as const)("%s", (stage, input) => {
    expect(deriveStage(input, defaultConfig)).toBe(stage);
  });
});
