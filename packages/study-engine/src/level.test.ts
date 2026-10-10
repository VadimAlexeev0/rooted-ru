import { describe, expect, it } from "vitest";

import { defaultConfig } from "./config";
import {
  frontierRank,
  initialLevelEstimate,
  knowProbability,
  levelSignalFor,
  updateLevelEstimate,
} from "./level";
import { prng } from "./simulation/harness";

const config = defaultConfig;

describe("level estimate", () => {
  it("seeds from the onboarding answer", () => {
    expect(frontierRank(initialLevelEstimate("none", config))).toBe(20);
    expect(frontierRank(initialLevelEstimate("basics", config))).toBe(400);
    expect(frontierRank(initialLevelEstimate("conversational", config))).toBe(
      2500
    );
  });

  it("predicts even odds at the frontier", () => {
    const estimate = initialLevelEstimate("basics", config);
    expect(knowProbability(estimate, 400, config)).toBeCloseTo(0.5);
    expect(knowProbability(estimate, 50, config)).toBeGreaterThan(0.9);
    expect(knowProbability(estimate, 5000, config)).toBeLessThan(0.1);
  });

  it("moves up on known words and down on unknown ones", () => {
    const start = initialLevelEstimate("basics", config);
    const up = updateLevelEstimate(
      start,
      { frequencyRank: 900, known: true },
      config
    );
    const down = updateLevelEstimate(
      start,
      { frequencyRank: 200, known: false },
      config
    );
    expect(up.theta).toBeGreaterThan(start.theta);
    expect(down.theta).toBeLessThan(start.theta);
    expect(up.signals).toBe(1);
  });

  it("starts from 'none' when there is no estimate yet", () => {
    const next = updateLevelEstimate(
      null,
      { frequencyRank: 5, known: true },
      config
    );
    expect(frontierRank(next)).toBeGreaterThan(20);
  });

  it("stays within bounds", () => {
    let estimate = initialLevelEstimate("none", config);
    for (let i = 0; i < 200; i += 1) {
      estimate = updateLevelEstimate(
        estimate,
        { frequencyRank: 1, known: false },
        config
      );
    }
    expect(frontierRank(estimate)).toBe(config.level.minFrontier);
  });

  it("converges on a learner's real level, weighted by frequency", () => {
    const random = prng(3);
    const trueFrontier = 1500;
    let estimate = initialLevelEstimate("none", config);
    for (let i = 0; i < 150; i += 1) {
      // New words are picked near the current estimate, like buildSession does.
      const rank = Math.max(
        1,
        Math.round(frontierRank(estimate) * (0.5 + random() * 1.5))
      );
      const p = 1 / (1 + Math.exp(-2.5 * Math.log(trueFrontier / rank)));
      estimate = updateLevelEstimate(
        estimate,
        { frequencyRank: rank, known: random() < p },
        config
      );
    }
    const rank = frontierRank(estimate);
    expect(rank).toBeGreaterThan(trueFrontier / 1.6);
    expect(rank).toBeLessThan(trueFrontier * 1.6);
  });
});

describe("levelSignalFor", () => {
  it("reads signals from new words only", () => {
    const learn = { choice: "learn", prompt: "intro" } as const;
    const verified = {
      claimedKnown: true,
      correct: true,
      prompt: "check",
    } as const;
    const failed = {
      claimedKnown: true,
      correct: false,
      prompt: "check",
    } as const;
    expect(levelSignalFor(null, learn, 50)).toEqual({
      frequencyRank: 50,
      known: false,
    });
    expect(levelSignalFor(null, verified, 50)).toEqual({
      frequencyRank: 50,
      known: true,
    });
    expect(levelSignalFor(null, failed, 50)).toEqual({
      frequencyRank: 50,
      known: false,
    });
    expect(
      levelSignalFor(null, { choice: "know", prompt: "intro" }, 50)
    ).toBeNull();
    expect(
      levelSignalFor(null, { correct: true, prompt: "check" }, 50)
    ).toBeNull();
  });
});
