// Rooted Premium (product spec §8). Prices were set by Vadim on 15 Oct 2026.
// Web sells through Stripe Checkout; native through RevenueCat once the
// stores exist. One entitlement on the server decides, whichever sold it.

export type PlanId = "yearly" | "monthly";

export interface Plan {
  id: PlanId;
  /** "£39.99" */
  price: string;
  period: "year" | "month";
  /** The yearly plan's monthly equivalent, for comparison. */
  perMonth?: string;
  badge?: string;
}

export const TRIAL_DAYS = 7;

export const PLANS: Record<PlanId, Plan> = {
  monthly: { id: "monthly", period: "month", price: "£4.99" },
  yearly: {
    badge: "Save 33%",
    id: "yearly",
    perMonth: "£3.33",
    period: "year",
    price: "£39.99",
  },
};

/** The line under the button when the learner already had a trial. */
export function subscribeTerms(plan: PlanId): string {
  const { period, price } = PLANS[plan];
  return `${price} a ${period}, starting today. Cancel any time; Premium stays on until the period ends.`;
}

/** The line under the trial button: what happens after the trial. */
export function trialTerms(plan: PlanId): string {
  const { period, price } = PLANS[plan];
  return `${TRIAL_DAYS} days free, then ${price} a ${period}. Cancel any time before the trial ends and you won’t be charged.`;
}

/** What Premium adds on top of the free core (§8). */
export const PREMIUM_FEATURES = [
  {
    detail: "Match and more, without touching your schedule.",
    key: "practice",
    title: "Practice games",
  },
  {
    detail: "Every set, from Food and drink to Politics. Free has six.",
    key: "sets",
    title: "All Explore sets",
  },
  {
    detail: "Type and Listen cards: spell words from memory, pick them by ear.",
    key: "typing",
    title: "Typing and listening",
  },
  {
    detail: "Reviews and new words stay free, forever.",
    key: "free",
    title: "Your words are always yours",
  },
] as const;

/** Result of asking for a trial before payments exist. */
export type TrialResult = "started" | "unavailable" | "cancelled";

/** The learner's Premium, as `billing.status` returns it. */
export interface PremiumState {
  premium: boolean;
  trial: boolean;
  expiresAt: Date | string | null;
  source: string | null;
}

/**
 * Where the learner's Premium is billed, in words, or null without it. One
 * Premium can come from only one place, so this tells them where to manage
 * it.
 */
export function billedThrough(state?: PremiumState): string | null {
  if (!state?.premium) {
    return null;
  }
  switch (state.source) {
    case "stripe": {
      return "Billed by Stripe for rootedrussian.com";
    }
    case "revenuecat": {
      return "Billed through the App Store or Google Play";
    }
    case "admin": {
      return "A gift from Rooted Russian";
    }
    default: {
      return null;
    }
  }
}

/** The value beside "Rooted Premium" in Settings. */
export function premiumLabel(state?: PremiumState): string {
  if (!state?.premium) {
    return `${TRIAL_DAYS} days free`;
  }
  if (!state.expiresAt) {
    return "Active";
  }
  const until = new Date(state.expiresAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
  return state.trial ? `Trial until ${until}` : `Active until ${until}`;
}

/**
 * The "Rooted Premium" row in Settings. Free shows the trial offer beside
 * the label; with Premium, the status and where it's billed sit under it,
 * where a phone has room for them.
 */
export function premiumRow(state?: PremiumState): {
  detail?: string;
  value?: string;
} {
  if (!state?.premium) {
    return { value: premiumLabel(state) };
  }
  const billed = billedThrough(state);
  return {
    detail: billed ? `${premiumLabel(state)} · ${billed}` : premiumLabel(state),
  };
}
