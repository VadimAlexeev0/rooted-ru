import { defaultConfig } from "@rooted-ru/study-engine";
import type { WordState } from "@rooted-ru/study-engine";
import { describe, expect, it } from "vitest";

import { recallHistory } from "./recall-history";
import { storeWordState } from "./state";

const DAY_MS = 86_400_000;
const NOW = new Date("2026-10-15T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);
const lastDays = (days: number) =>
  Array.from({ length: days }, (_, index) => daysAgo(days - 1 - index));

const solid = (reviewed: Date): WordState => ({
  difficulty: 5,
  due: new Date(reviewed.getTime() + 30 * DAY_MS),
  lapses: 0,
  lastReview: reviewed,
  learningStep: 0,
  phase: "review",
  reps: 4,
  scheduledDays: 30,
  stability: 30,
});

describe("recallHistory", () => {
  it("is all zeros with no words", () => {
    expect(recallHistory(new Map(), [], lastDays(5), defaultConfig)).toEqual([
      0, 0, 0, 0, 0,
    ]);
  });

  it("drops a word before the day it was first learned", () => {
    const current = new Map([
      [1, solid(daysAgo(2))],
      [2, solid(daysAgo(10))],
    ]);
    const changes = [{ before: null, reviewedAt: daysAgo(2), wordId: 1 }];
    const points = recallHistory(current, changes, lastDays(5), defaultConfig);
    expect(points).toHaveLength(5);
    // 4 and 3 days ago only word 2 existed; from 2 days ago, both.
    expect(points.slice(0, 2).every((point) => point === 1)).toBe(true);
    expect(points.at(-1)).toBe(2);
  });

  it("puts a word back to its earlier state across a review", () => {
    const earlier = solid(daysAgo(20));
    const current = new Map([[1, solid(daysAgo(1))]]);
    const changes = [
      {
        before: storeWordState(earlier),
        reviewedAt: daysAgo(1),
        wordId: 1,
      },
    ];
    const points = recallHistory(current, changes, lastDays(3), defaultConfig);
    expect(points).toEqual([1, 1, 1]);
  });
});
