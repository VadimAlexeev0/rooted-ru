import type { Database } from "@rooted-ru/db";
import { user } from "@rooted-ru/db/schema/auth";
import { eq } from "drizzle-orm";

import { setEntitlement } from "./entitlement";
import type { EntitlementWrite } from "./entitlement";

// RevenueCat webhooks (native in-app purchases, plan M10). The app logs in
// to RevenueCat with the Better Auth user id, so `app_user_id` is ours.
// https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields

export interface RevenueCatEvent {
  type: string;
  app_user_id?: string;
  product_id?: string | null;
  expiration_at_ms?: number | null;
  period_type?: string | null;
}

/** Events that say nothing about access, or that we don't act on. */
const IGNORED = new Set(["TEST", "TRANSFER", "SUBSCRIBER_ALIAS"]);

/**
 * What an event means for the learner's entitlement, or null to ignore it.
 * A cancellation keeps access until the period ends, so only an expiration
 * ends it; everything else carries the current expiry.
 */
export function entitlementFromEvent(
  event: RevenueCatEvent
): EntitlementWrite | null {
  if (IGNORED.has(event.type) || !event.app_user_id) {
    return null;
  }
  const expiresAt =
    typeof event.expiration_at_ms === "number"
      ? new Date(event.expiration_at_ms)
      : null;
  if (event.type === "EXPIRATION") {
    return {
      expiresAt,
      productId: event.product_id ?? null,
      source: "revenuecat",
      status: "expired",
      userId: event.app_user_id,
    };
  }
  return {
    expiresAt,
    productId: event.product_id ?? null,
    source: "revenuecat",
    status: event.period_type === "TRIAL" ? "trialing" : "active",
    userId: event.app_user_id,
  };
}

/**
 * Applies one webhook event. Unknown users are skipped (an anonymous
 * learner deleted since, or a sandbox id): RevenueCat would otherwise
 * retry an event we can never store.
 */
export async function applyRevenueCatEvent(
  db: Database,
  event: RevenueCatEvent,
  now: Date
): Promise<"applied" | "ignored"> {
  const write = entitlementFromEvent(event);
  if (!write) {
    return "ignored";
  }
  const [known] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, write.userId))
    .limit(1);
  if (!known) {
    return "ignored";
  }
  await setEntitlement(db, write, now);
  return "applied";
}
