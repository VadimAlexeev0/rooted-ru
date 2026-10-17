import { ORPCError } from "@orpc/server";
import { premiumStatus } from "@rooted-ru/db/entitlement";

import type { Context } from "../context";

// Rooted Premium on the server (plan §6, spec §8). Entitlements are written
// by store webhooks (Stripe through Better Auth, RevenueCat) or an admin
// grant, and read here. Core study is never gated: only the extras in spec
// §8 check `requirePremium`.

export {
  endEntitlement,
  hadPremium,
  premiumStatus,
  setEntitlement,
} from "@rooted-ru/db/entitlement";
export type {
  EntitlementSource,
  EntitlementStatus,
  EntitlementWrite,
  PremiumStatus,
} from "@rooted-ru/db/entitlement";

/**
 * Throws PREMIUM_REQUIRED (402) unless the learner has Premium. While
 * `premiumEnforced` is off (before payments launch) everything is open.
 */
export async function requirePremium(
  context: Pick<Context, "db" | "premiumEnforced">,
  userId: string,
  now: Date
): Promise<void> {
  if (!context.premiumEnforced) {
    return;
  }
  const status = await premiumStatus(context.db, userId, now);
  if (!status.premium) {
    throw new ORPCError("PREMIUM_REQUIRED", {
      message: "This is part of Rooted Premium.",
      status: 402,
    });
  }
}

/** Whether Premium extras are open to this learner right now. */
export async function hasExtras(
  context: Pick<Context, "db" | "premiumEnforced">,
  userId: string,
  now: Date
): Promise<boolean> {
  if (!context.premiumEnforced) {
    return true;
  }
  const status = await premiumStatus(context.db, userId, now);
  return status.premium;
}
