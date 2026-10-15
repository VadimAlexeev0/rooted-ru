import type { PlanId, TrialResult } from "@rooted-ru/client/billing/plans";
import * as SecureStore from "expo-secure-store";

/**
 * Starts a Premium free trial. Payments aren't wired yet: M10 replaces this
 * with a RevenueCat purchase of the plan's package, and the server records
 * the entitlement from RevenueCat's webhook.
 */
export function requestTrial(_plan: PlanId): Promise<TrialResult> {
  return Promise.resolve("unavailable");
}

/** Restores a purchase made on another device or before a reinstall. */
export function restorePurchases(): Promise<"restored" | "none"> {
  return Promise.resolve("none");
}

const FIRST_ROUND_OFFER = "rootedrussian.offer.first-round";

/**
 * True the first time it's asked on this device: the paywall follows the
 * learner's first finished round once, never again.
 */
export async function takeFirstRoundOffer(): Promise<boolean> {
  try {
    if (await SecureStore.getItemAsync(FIRST_ROUND_OFFER)) {
      return false;
    }
    await SecureStore.setItemAsync(FIRST_ROUND_OFFER, "shown");
    return true;
  } catch {
    return false;
  }
}
