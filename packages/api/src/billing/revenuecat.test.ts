import { describe, expect, it } from "vitest";

import { entitlementFromEvent } from "./revenuecat";

const base = {
  app_user_id: "user-1",
  expiration_at_ms: Date.UTC(2026, 10, 1),
  product_id: "rooted_premium_yearly",
};

describe("entitlementFromEvent", () => {
  it("starts a trial", () => {
    expect(
      entitlementFromEvent({
        ...base,
        period_type: "TRIAL",
        type: "INITIAL_PURCHASE",
      })
    ).toMatchObject({ source: "revenuecat", status: "trialing" });
  });

  it("keeps access through a cancellation until expiry", () => {
    expect(
      entitlementFromEvent({
        ...base,
        period_type: "NORMAL",
        type: "CANCELLATION",
      })
    ).toMatchObject({
      expiresAt: new Date(base.expiration_at_ms),
      status: "active",
    });
  });

  it("ends access on expiration", () => {
    expect(entitlementFromEvent({ ...base, type: "EXPIRATION" })).toMatchObject(
      { status: "expired" }
    );
  });

  it("ignores test events and events without a user", () => {
    expect(entitlementFromEvent({ ...base, type: "TEST" })).toBeNull();
    expect(entitlementFromEvent({ type: "RENEWAL" })).toBeNull();
  });
});
