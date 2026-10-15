import { describe, expect, it } from "vitest";

import { computeStreak } from "./streak";
import { addLocalDays } from "./time";

const TODAY = "2026-10-15";
const days = (...offsets: number[]) =>
  new Set(offsets.map((offset) => addLocalDays(TODAY, -offset)));

describe("computeStreak", () => {
  it("is zero with no sessions", () => {
    expect(computeStreak(new Set(), TODAY)).toBe(0);
  });

  it("counts consecutive days ending today", () => {
    expect(computeStreak(days(0, 1, 2), TODAY)).toBe(3);
  });

  it("still counts when today isn't done yet", () => {
    expect(computeStreak(days(1, 2), TODAY)).toBe(2);
  });

  it("ends after two missed days", () => {
    expect(computeStreak(days(0, 3, 4), TODAY)).toBe(1);
  });

  it("forgives one missed day", () => {
    expect(computeStreak(days(0, 2, 3), TODAY)).toBe(3);
  });

  it("forgives at most one day a week", () => {
    expect(computeStreak(days(0, 2, 4, 5), TODAY)).toBe(2);
    expect(computeStreak(days(0, 2, 3, 4, 5, 6, 7, 8, 10), TODAY)).toBe(9);
  });
});
