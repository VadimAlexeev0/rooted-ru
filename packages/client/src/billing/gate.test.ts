import { ORPCError } from "@orpc/client";
import { describe, expect, it } from "vitest";

import { isPremiumRequired, premiumLocked } from "./gate";

describe("isPremiumRequired", () => {
  it("spots the server's Premium refusal", () => {
    expect(isPremiumRequired(new ORPCError("PREMIUM_REQUIRED"))).toBe(true);
    expect(isPremiumRequired(new ORPCError("NOT_FOUND"))).toBe(false);
    expect(isPremiumRequired(new Error("offline"))).toBe(false);
    expect(isPremiumRequired(null)).toBe(false);
  });
});

describe("premiumLocked", () => {
  it("locks only when enforced and without Premium", () => {
    expect(premiumLocked({ enforced: true, premium: false })).toBe(true);
    expect(premiumLocked({ enforced: true, premium: true })).toBe(false);
    expect(premiumLocked({ enforced: false, premium: false })).toBe(false);
    expect(premiumLocked()).toBe(false);
  });
});
