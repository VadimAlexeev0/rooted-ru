import { describe, expect, it } from "vitest";

import { createConfig, defaultConfig } from "./config";

describe("createConfig", () => {
  it("returns the defaults with no overrides", () => {
    expect(createConfig()).toEqual(defaultConfig);
  });

  it("merges nested overrides without touching the defaults", () => {
    const config = createConfig({ fsrs: { targetRecall: 0.85 } });
    expect(config.fsrs.targetRecall).toBe(0.85);
    expect(config.fsrs.learningSteps).toEqual(defaultConfig.fsrs.learningSteps);
    expect(defaultConfig.fsrs.targetRecall).toBe(0.9);
  });

  it("rejects values the engine can't schedule with", () => {
    expect(() => createConfig({ fsrs: { targetRecall: 1 } })).toThrow(
      RangeError
    );
    expect(() => createConfig({ stages: { solidFromDays: 90 } })).toThrow(
      RangeError
    );
    expect(() => createConfig({ session: { newWordCap: { min: 8 } } })).toThrow(
      RangeError
    );
  });
});
