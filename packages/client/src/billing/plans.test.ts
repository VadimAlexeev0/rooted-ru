import { describe, expect, it } from "vitest";

import { PLANS, trialTerms } from "./plans";

describe("plans", () => {
  it("prices the yearly plan below twelve months", () => {
    const monthly = Number(PLANS.monthly.price.slice(1));
    const yearly = Number(PLANS.yearly.price.slice(1));
    expect(Math.round((1 - yearly / (monthly * 12)) * 100)).toBe(33);
    expect(Number(PLANS.yearly.perMonth?.slice(1))).toBeCloseTo(yearly / 12, 2);
  });

  it("states the terms after the trial", () => {
    expect(trialTerms("monthly")).toContain("then £4.99 a month");
  });
});
