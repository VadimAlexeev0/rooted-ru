import type { PlanId } from "@rooted-ru/client/billing/plans";

import { authClient } from "./auth-client";

/** Better Auth's Stripe plugin name for Rooted Premium (packages/auth). */
const PREMIUM_PLAN = "premium";

/**
 * Sends the learner to Stripe Checkout for a plan. The server refuses
 * guests and learners with Premium elsewhere, adds the trial only if they
 * never had one, and records Premium from Stripe's webhook. Resolves with
 * the server's reason when it refuses; on success the page navigates away.
 */
export async function startCheckout(plan: PlanId): Promise<string | null> {
  const { origin } = window.location;
  const { error } = await authClient.subscription.upgrade({
    annual: plan === "yearly",
    cancelUrl: `${origin}/premium`,
    plan: PREMIUM_PLAN,
    successUrl: `${origin}/premium?checkout=done`,
  });
  return error ? (error.message ?? "Checkout couldn’t start.") : null;
}

/** Opens Stripe's billing portal: change plan, card, or cancel. */
export async function openBillingPortal(): Promise<string | null> {
  const { error } = await authClient.subscription.billingPortal({
    returnUrl: `${window.location.origin}/premium`,
  });
  return error ? (error.message ?? "Billing couldn’t open.") : null;
}

const FIRST_ROUND_OFFER = "rootedrussian.offer.first-round";

/**
 * True the first time it's asked in this browser: the paywall follows the
 * learner's first finished round once, never again.
 */
export function takeFirstRoundOffer(): boolean {
  try {
    if (localStorage.getItem(FIRST_ROUND_OFFER)) {
      return false;
    }
    localStorage.setItem(FIRST_ROUND_OFFER, "shown");
    return true;
  } catch {
    return false;
  }
}
