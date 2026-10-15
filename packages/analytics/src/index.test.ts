import { describe, expect, it } from "vitest";

import { createAnalytics, noAnalytics } from "./index";
import type { AnalyticsSink } from "./index";

function recorder() {
  const calls: unknown[][] = [];
  const sink: AnalyticsSink = {
    capture: (...args) => calls.push(["capture", ...args]),
    identify: (...args) => calls.push(["identify", ...args]),
    reset: () => calls.push(["reset"]),
  };
  return { calls, sink };
}

describe("analytics", () => {
  it("forwards typed events to the sink", () => {
    const { calls, sink } = recorder();
    const analytics = createAnalytics(sink);
    analytics.track("word_saved", { saved: true });
    analytics.track("onboarding_skipped");
    analytics.identify("user-1", { anonymous: true });
    expect(calls).toEqual([
      ["capture", "word_saved", { saved: true }],
      ["capture", "onboarding_skipped", {}],
      ["identify", "user-1", { anonymous: true }],
    ]);
  });

  it("never throws, even when the sink does", () => {
    const analytics = createAnalytics({
      capture: () => {
        throw new Error("offline");
      },
      identify: () => null,
      reset: () => null,
    });
    expect(() => analytics.track("onboarding_skipped")).not.toThrow();
    expect(() => noAnalytics.track("onboarding_skipped")).not.toThrow();
  });
});
