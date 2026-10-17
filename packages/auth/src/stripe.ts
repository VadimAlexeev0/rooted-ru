import { stripe } from "@better-auth/stripe";
import type { Subscription } from "@better-auth/stripe";
import type { Database } from "@rooted-ru/db";
import {
  endEntitlement,
  premiumStatus,
  setEntitlement,
} from "@rooted-ru/db/entitlement";
import type { EntitlementWrite } from "@rooted-ru/db/entitlement";
import { subscription as subscriptionTable } from "@rooted-ru/db/schema/auth";
import { entitlement } from "@rooted-ru/db/schema/billing";
import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";
import { eq } from "drizzle-orm";
import { Stripe } from "stripe";

// Rooted Premium on web (plan M10): Better Auth's Stripe plugin runs
// checkout, the billing portal and the webhook; its subscription hooks keep
// the learner's `stripe` entitlement row in step, and the API only ever
// reads entitlements. Stripe Managed Payments is merchant of record, so it
// handles tax and payment methods: Checkout takes none of those parameters.

/** Stripe price lookup keys; packages/infra/scripts/stripe-setup.ts makes them. */
export const STRIPE_LOOKUP_KEYS = {
  monthly: "rooted_premium_monthly",
  yearly: "rooted_premium_yearly",
} as const;

/** The plugin's plan name for Rooted Premium. */
export const PREMIUM_PLAN = "premium";

/** Free days before the first charge; a card is taken up front. */
export const STRIPE_TRIAL_DAYS = 7;

/**
 * Days of access kept past a paid period's end, so a renewal webhook that
 * arrives late never locks a paying learner out.
 */
const RENEWAL_GRACE_DAYS = 2;
const DAY_MS = 86_400_000;

/** Stripe statuses that keep Premium on. past_due: Stripe is still retrying. */
const ACTIVE_STATUSES = new Set(["active", "past_due"]);

/** Statuses a subscription can be cancelled from. */
const LIVE_STATUSES = new Set(["active", "past_due", "trialing", "unpaid"]);

export interface StripeConfig {
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
}

export function stripeClient(secretKey: string): Stripe {
  return new Stripe(secretKey, {
    httpClient: Stripe.createFetchHttpClient(),
  });
}

/**
 * What a subscription row means for the learner's entitlement, or null
 * while it is still incomplete (checkout not finished): nothing to record.
 */
export function stripeEntitlement(
  row: Pick<
    Subscription,
    "plan" | "referenceId" | "status" | "periodEnd" | "trialEnd"
  >
): EntitlementWrite | null {
  const base = {
    productId: row.plan,
    source: "stripe" as const,
    userId: row.referenceId,
  };
  if (row.status === "trialing") {
    return {
      ...base,
      expiresAt: row.trialEnd ?? row.periodEnd ?? null,
      status: "trialing",
    };
  }
  if (ACTIVE_STATUSES.has(row.status)) {
    const end = row.periodEnd?.getTime();
    return {
      ...base,
      expiresAt:
        end === undefined ? null : new Date(end + RENEWAL_GRACE_DAYS * DAY_MS),
      status: "active",
    };
  }
  if (row.status === "incomplete") {
    return null;
  }
  return { ...base, status: "expired" };
}

/** Writes the learner's `stripe` entitlement from a subscription row. */
export async function syncStripeEntitlement(
  db: Database,
  row: Subscription,
  now: Date
): Promise<void> {
  const write = stripeEntitlement(row);
  if (!write) {
    return;
  }
  if (write.status === "expired") {
    await endEntitlement(db, write.userId, "stripe", now);
    return;
  }
  await setEntitlement(db, write, now);
}

/**
 * Why this learner can't start a Stripe checkout, or null if they can. A
 * guest needs an account first (so a purchase is never stranded on one
 * device), and Premium from another store isn't sold twice.
 */
export async function checkoutRefusal(
  db: Database,
  user: { id: string; isAnonymous?: boolean | null },
  now: Date
): Promise<string | null> {
  if (user.isAnonymous) {
    return "Create an account before subscribing.";
  }
  const status = await premiumStatus(db, user.id, now);
  if (status.premium && status.source !== "stripe") {
    return status.source === "revenuecat"
      ? "You already have Premium through the app store."
      : "You already have Premium.";
  }
  return null;
}

/** Whether the learner has ever had Premium from any source: no second trial. */
export async function hadPremium(
  db: Database,
  userId: string
): Promise<boolean> {
  const rows = await db
    .select({ source: entitlement.source })
    .from(entitlement)
    .where(eq(entitlement.userId, userId))
    .limit(1);
  return rows.length > 0;
}

/**
 * Cancels every live Stripe subscription the learner has, at once, before
 * their account is deleted, so nobody is billed for an account that's gone.
 */
export async function cancelStripeSubscriptions(
  client: Stripe,
  db: Database,
  userId: string
): Promise<void> {
  const rows = await db
    .select({
      status: subscriptionTable.status,
      stripeSubscriptionId: subscriptionTable.stripeSubscriptionId,
    })
    .from(subscriptionTable)
    .where(eq(subscriptionTable.referenceId, userId));
  for (const row of rows) {
    if (row.stripeSubscriptionId && LIVE_STATUSES.has(row.status ?? "")) {
      // oxlint-disable-next-line no-await-in-loop -- a learner has one or two
      await client.subscriptions.cancel(row.stripeSubscriptionId);
    }
  }
  await db
    .delete(subscriptionTable)
    .where(eq(subscriptionTable.referenceId, userId));
}

/** Refuses checkout to guests and to learners with Premium elsewhere. */
function checkoutGuard(db: Database): BetterAuthPlugin {
  return {
    hooks: {
      before: [
        {
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            if (!session) {
              return;
            }
            const refusal = await checkoutRefusal(db, session.user, new Date());
            if (refusal) {
              throw new APIError("FORBIDDEN", { message: refusal });
            }
          }),
          matcher: (ctx) => ctx.path === "/subscription/upgrade",
        },
      ],
    },
    id: "rooted-checkout-guard",
  };
}

/** The Stripe plugins, or none while the stage has no Stripe keys. */
export function stripePlugins(
  env: StripeConfig,
  db: Database
): BetterAuthPlugin[] {
  if (!(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET)) {
    return [];
  }
  const sync = async ({ subscription }: { subscription: Subscription }) => {
    await syncStripeEntitlement(db, subscription, new Date());
  };
  return [
    checkoutGuard(db),
    stripe({
      stripeClient: stripeClient(env.STRIPE_SECRET_KEY),
      stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
      subscription: {
        enabled: true,
        getCheckoutSessionParams: async ({ user }) => ({
          params: {
            // Managed Payments collects the address and tax details itself
            // and refuses customer_update; an empty one stops the plugin
            // adding its own.
            customer_update: {},
            managed_payments: { enabled: true },
            // One trial per learner, ever, whichever store it came from.
            ...((await hadPremium(db, user.id))
              ? { subscription_data: { trial_period_days: undefined } }
              : {}),
          },
        }),
        onSubscriptionCancel: sync,
        onSubscriptionComplete: sync,
        onSubscriptionCreated: sync,
        onSubscriptionDeleted: sync,
        onSubscriptionUpdate: sync,
        plans: [
          {
            annualDiscountLookupKey: STRIPE_LOOKUP_KEYS.yearly,
            freeTrial: { days: STRIPE_TRIAL_DAYS },
            lookupKey: STRIPE_LOOKUP_KEYS.monthly,
            name: PREMIUM_PLAN,
          },
        ],
      },
    }) as unknown as BetterAuthPlugin,
  ];
}
