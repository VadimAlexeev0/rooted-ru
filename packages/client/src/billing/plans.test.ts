import { describe, expect, it } from "vitest";

import { PLANS, premiumLabel, trialTerms } from "./plans";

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

describe("premiumLabel", () => {
  it("offers the trial without Premium", () => {
    expect(premiumLabel()).toBe("7 days free");
    expect(
      premiumLabel({
        expiresAt: null,
        premium: false,
        source: null,
        trial: false,
      })
    ).toBe("7 days free");
  });

  it("says how long Premium lasts", () => {
    expect(
      premiumLabel({
        expiresAt: null,
        premium: true,
        source: "admin",
        trial: false,
      })
    ).toBe("Active");
    expect(
      premiumLabel({
        expiresAt: "2026-10-23T12:00:00Z",
        premium: true,
        source: "revenuecat",
        trial: true,
      })
    ).toBe("Trial until 23 Oct");
  });
});
