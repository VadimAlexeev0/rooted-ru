import { describe, expect, it } from "vitest";

import { defaultConfig } from "../config";
import { frontierRank } from "../level";
import { reviewWord } from "../review";
import { simulate } from "./harness";
import type { LearnerProfile, SimulationResult } from "./harness";

const DAY_MS = 86_400_000;

const profile: LearnerProfile = {
  abandonChance: 0.1,
  days: 90,
  knownFrontier: 300,
  memoryFactor: 1,
  seed: 7,
  sessionLength: "standard",
  sessionsPerDay: 2,
  skipDayChance: 0.1,
  vocabularySize: 3000,
};

const average = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

const failRate = (result: SimulationResult) => {
  const rated = result.answers.filter((a) => a.result.rating);
  return rated.filter((a) => a.result.rating === "again").length / rated.length;
};

const runs = new Map<string, SimulationResult>();
const run = (name: string, overrides: Partial<LearnerProfile> = {}) => {
  let result = runs.get(name);
  if (!result) {
    result = simulate({ ...profile, ...overrides }, defaultConfig);
    runs.set(name, result);
  }
  return result;
};

describe("90-day simulation", () => {
  it("never strands a studied word", () => {
    for (const seed of [7, 11, 23]) {
      const result = run(`seed-${seed}`, { seed });
      expect(result.states.size).toBeGreaterThan(100);
      for (const state of result.states.values()) {
        expect(Number.isFinite(state.due.getTime())).toBe(true);
        expect(state.due.getTime()).toBeGreaterThan(state.lastReview.getTime());
        // Daily study keeps the backlog small: nothing sits overdue for a week.
        expect(result.end.getTime() - state.due.getTime()).toBeLessThan(
          7 * DAY_MS
        );
      }
    }
  });

  it("serves abandoned new words again", () => {
    const result = run("seed-7");
    const abandoned = result.sessions.flatMap((s) =>
      s.abandoned ? s.unratedIntros.map((id) => ({ day: s.day, id })) : []
    );
    expect(abandoned.length).toBeGreaterThan(0);
    for (const { day, id } of abandoned) {
      // Stateless, so a later session can pick it up again as a new word.
      const servedLater = result.answers.some(
        (a) => a.wordId === id && a.day > day
      );
      const ratedLater = result.states.has(id);
      expect(servedLater || !ratedLater).toBe(true);
    }
    const reintroduced = abandoned.filter(({ day, id }) =>
      result.answers.some((a) => a.wordId === id && a.day > day)
    );
    expect(reintroduced.length).toBeGreaterThan(0);
  });

  it("never pushes an interval out on same-day repeats", () => {
    const result = run("seed-7");
    // However often a review word is answered in one day, it is never
    // scheduled further out than a single successful review that morning
    // would have put it.
    const ceiling = new Map<string, number>();
    let checked = 0;
    for (const answer of result.answers) {
      const { before, state, rating } = answer.result;
      if (!(rating && state)) {
        continue;
      }
      const key = `${answer.wordId}:${answer.day}`;
      const limit = ceiling.get(key);
      if (limit === undefined) {
        if (before?.phase === "review") {
          const single = reviewWord(
            before,
            { prompt: "recall", remembered: true },
            answer.at,
            defaultConfig
          );
          ceiling.set(key, single.state?.due.getTime() ?? 0);
        }
        continue;
      }
      checked += 1;
      expect(state.due.getTime()).toBeLessThanOrEqual(limit);
    }
    expect(checked).toBeGreaterThan(10);
  });

  it("backs off new words when the fail rate rises", () => {
    const strong = run("seed-7");
    const weak = run("weak", { memoryFactor: 0.3 });
    expect(failRate(weak)).toBeGreaterThan(failRate(strong));
    expect(average(weak.sessions.map((s) => s.newWords))).toBeLessThan(
      average(strong.sessions.map((s) => s.newWords))
    );
    for (const session of weak.sessions) {
      if (session.recentRecall !== null && session.recentRecall < 0.8) {
        expect(session.newWords).toBeLessThanOrEqual(
          defaultConfig.session.newWordCap.min
        );
      }
    }
  });

  it("backs off within one learner when memory gets worse", () => {
    const result = run("decline", {
      memoryFactor: (day) => (day < 45 ? 1 : 0.25),
    });
    const before = result.sessions.filter((s) => s.day >= 30 && s.day < 45);
    const after = result.sessions.filter((s) => s.day >= 60);
    expect(average(after.map((s) => s.newWordCap))).toBeLessThan(
      average(before.map((s) => s.newWordCap))
    );
  });

  it("keeps sessions bounded", () => {
    const result = run("seed-7");
    for (const session of result.sessions) {
      expect(session.cardsShown).toBeLessThanOrEqual(
        session.plannedCards + session.repeatBudget
      );
    }
  });

  it("estimates the learner's level from new-word answers", () => {
    const rank = frontierRank(run("seed-7").level ?? { signals: 0, theta: 0 });
    expect(rank).toBeGreaterThan(150);
    expect(rank).toBeLessThan(600);
  });
});
