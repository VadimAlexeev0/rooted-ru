import { describe, expect, it } from "vitest";

import { costOf, modelLabel, priceOf, reasoningOf } from "./model";

describe("text model", () => {
  it("prices each model, from its id or its run label", () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000 };
    expect(costOf(usage, "deepseek-flash")).toBeCloseTo(1.5);
    expect(costOf(usage, "claude-haiku-5-5, thinking low")).toBeCloseTo(0.6);
    expect(priceOf("some-new-model").output).toBe(1.2);
  });

  it("reads the thinking effort", () => {
    expect(reasoningOf()).toBe("high");
    expect(reasoningOf("off")).toBeUndefined();
    expect(reasoningOf("medium")).toBe("medium");
    expect(modelLabel("claude-haiku-5-5")).toBe(
      "claude-haiku-5-5, thinking off"
    );
  });
});
