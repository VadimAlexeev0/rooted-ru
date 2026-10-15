import type { PlanId, TrialResult } from "@rooted-ru/client/billing/plans";

/**
 * Starts a Premium free trial. Payments aren't wired yet: M10 replaces this
 * with a checkout, and the server records the entitlement from its webhook.
 */
export function requestTrial(_plan: PlanId): Promise<TrialResult> {
  return Promise.resolve("unavailable");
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
