import type { Subscription } from "@better-auth/stripe";
import { describe, expect, it } from "vitest";

import { stripeEntitlement } from "./stripe";

const DAY = 86_400_000;
const periodEnd = new Date("2026-11-17T00:00:00Z");
const row = (status: Subscription["status"]) => ({
  periodEnd,
  plan: "premium",
  referenceId: "user-1",
  status,
  trialEnd: new Date("2026-10-24T00:00:00Z"),
});

describe("stripeEntitlement", () => {
  it("records a trial until the trial ends", () => {
    expect(stripeEntitlement(row("trialing"))).toEqual({
      expiresAt: new Date("2026-10-24T00:00:00Z"),
      productId: "premium",
      source: "stripe",
      status: "trialing",
      userId: "user-1",
    });
  });

  it("keeps paid and retrying subscriptions on past the period by a grace", () => {
    for (const status of ["active", "past_due"] as const) {
      expect(stripeEntitlement(row(status))).toMatchObject({
        expiresAt: new Date(periodEnd.getTime() + 2 * DAY),
        status: "active",
      });
    }
  });

  it("ends cancelled, unpaid and expired subscriptions", () => {
    for (const status of [
      "canceled",
      "unpaid",
      "incomplete_expired",
      "paused",
    ] as const) {
      expect(stripeEntitlement(row(status))).toMatchObject({
        status: "expired",
      });
    }
  });

  it("records nothing for an unfinished checkout", () => {
    expect(stripeEntitlement(row("incomplete"))).toBeNull();
  });
});
