// Sets up Stripe for one stage (plan M10), idempotently: the Rooted Premium
// product and its two GBP prices, the billing portal, and the webhook into
// the server Worker. The webhook's signing secret is written to the stage's
// env file (never printed); deploy the stage afterwards to pick it up.
//
//   pnpm --filter @rooted-ru/infra stripe-setup dev
//
// Reads STRIPE_SECRET_KEY from packages/infra/.env.<stage>.local. A test key
// (sk_test_ or rk_test_) sets up test mode; a live key (sk_live_ or rk_live_)
// sets up live mode, and prod accepts only a live one. Finally it opens
// and expires one Checkout session shaped like the app's, to prove Managed
// Payments accepts it.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { Stripe } from "stripe";

const STAGES: Record<string, { api: string; web: string }> = {
  dev: { api: "dev-api.rootedrussian.com", web: "dev.rootedrussian.com" },
  prod: { api: "api.rootedrussian.com", web: "rootedrussian.com" },
};

// Kept in step with packages/auth/src/stripe.ts and PLANS in
// packages/client/src/billing/plans.ts.
const PRICES = [
  { amount: 499, interval: "month", lookupKey: "rooted_premium_monthly" },
  { amount: 3999, interval: "year", lookupKey: "rooted_premium_yearly" },
] as const;
const TRIAL_DAYS = 7;

/** Stripe's tax code for general electronically supplied services. */
const TAX_CODE = "txcd_10000000";
const PRODUCT_TAG = "rooted_premium";

/** What the Better Auth plugin's webhook handles. */
const EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
];

const stage = process.argv[2] ?? "";
const domains = STAGES[stage];
if (!domains) {
  throw new Error("usage: stripe-setup <dev|prod>");
}
const envFile = path.join(import.meta.dirname, "..", `.env.${stage}.local`);

function readEnv(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.split("\n")) {
    const match = /^(?<name>[A-Z0-9_]+)=(?<value>.*)$/u.exec(line.trim());
    const { name, value = "" } = match?.groups ?? {};
    if (name) {
      out.set(name, value.replaceAll(/^["']|["']$/gu, ""));
    }
  }
  return out;
}

/** Sets one variable in the env file, replacing its line or appending one. */
function withVariable(text: string, name: string, value: string): string {
  const line = new RegExp(`^${name}=.*$`, "mu");
  if (line.test(text)) {
    return text.replace(line, `${name}=${value}`);
  }
  return `${text.trimEnd()}\n${name}=${value}\n`;
}

const envText = await readFile(envFile, "utf-8");
const env = readEnv(envText);
const key = env.get("STRIPE_SECRET_KEY");
if (!key) {
  throw new Error(`STRIPE_SECRET_KEY is missing from ${envFile}`);
}
const stripe = new Stripe(key);
// A secret (sk_) or restricted (rk_) key; Stripe's "Full access except
// sensitive operations" key is a restricted one.
const mode = /^[rs]k_live_/u.test(key) ? "live" : "test";
if ((stage === "prod") !== (mode === "live")) {
  throw new Error(
    `${envFile} has a ${mode} key, but ${stage} needs ${stage === "prod" ? "a live" : "a test"} one`
  );
}
console.error(`Stripe ${mode} mode, stage ${stage}`);

// What Premium adds, matching the paywall (PREMIUM_FEATURES). Checkout and
// receipts show it.
const PRODUCT_DESCRIPTION =
  "Practice games, every Explore set, and Type and Listen cards in Rooted Russian. Reviews and new words stay free.";

async function premiumProduct(): Promise<Stripe.Product> {
  for await (const product of stripe.products.list({ active: true })) {
    if (product.metadata.rooted === PRODUCT_TAG) {
      if (
        product.tax_code !== TAX_CODE ||
        product.description !== PRODUCT_DESCRIPTION
      ) {
        return stripe.products.update(product.id, {
          description: PRODUCT_DESCRIPTION,
          tax_code: TAX_CODE,
        });
      }
      return product;
    }
  }
  return stripe.products.create({
    description: PRODUCT_DESCRIPTION,
    metadata: { rooted: PRODUCT_TAG },
    name: "Rooted Premium",
    tax_code: TAX_CODE,
  });
}

async function premiumPrice(
  product: Stripe.Product,
  spec: (typeof PRICES)[number]
): Promise<Stripe.Price> {
  const {
    data: [existing],
  } = await stripe.prices.list({
    active: true,
    lookup_keys: [spec.lookupKey],
  });
  const matches =
    existing &&
    existing.product === product.id &&
    existing.unit_amount === spec.amount &&
    existing.currency === "gbp" &&
    existing.tax_behavior === "inclusive" &&
    existing.recurring?.interval === spec.interval;
  if (matches) {
    return existing;
  }
  // A changed price gets a new Price; the lookup key moves to it, so new
  // checkouts use it while existing subscribers keep theirs.
  return stripe.prices.create({
    currency: "gbp",
    lookup_key: spec.lookupKey,
    product: product.id,
    recurring: { interval: spec.interval },
    tax_behavior: "inclusive",
    transfer_lookup_key: true,
    unit_amount: spec.amount,
  });
}

async function portal(product: Stripe.Product, prices: Stripe.Price[]) {
  const features: Stripe.BillingPortal.ConfigurationUpdateParams.Features = {
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: "at_period_end" },
    subscription_update: {
      default_allowed_updates: ["price"],
      enabled: true,
      products: [
        { prices: prices.map((price) => price.id), product: product.id },
      ],
      proration_behavior: "create_prorations",
    },
  };
  const businessProfile = {
    privacy_policy_url: `https://${domains.web}/privacy`,
    terms_of_service_url: `https://${domains.web}/terms`,
  };
  const {
    data: [current],
  } = await stripe.billingPortal.configurations.list({
    is_default: true,
  });
  if (current) {
    await stripe.billingPortal.configurations.update(current.id, {
      business_profile: businessProfile,
      default_return_url: `https://${domains.web}/settings`,
      features,
    });
    return;
  }
  await stripe.billingPortal.configurations.create({
    business_profile: businessProfile,
    default_return_url: `https://${domains.web}/settings`,
    features,
  });
}

/** The webhook, and its signing secret when one was just made. */
async function webhook(): Promise<string | null> {
  const url = `https://${domains.api}/api/auth/stripe/webhook`;
  const haveSecret = Boolean(env.get("STRIPE_WEBHOOK_SECRET"));
  for await (const endpoint of stripe.webhookEndpoints.list()) {
    if (endpoint.url !== url) {
      continue;
    }
    if (haveSecret) {
      await stripe.webhookEndpoints.update(endpoint.id, {
        disabled: false,
        enabled_events: EVENTS,
      });
      return null;
    }
    // Stripe only shows a secret once; without ours, start again.
    await stripe.webhookEndpoints.del(endpoint.id);
  }
  const created = await stripe.webhookEndpoints.create({
    description: `Rooted Russian ${stage}: Better Auth Stripe plugin`,
    enabled_events: EVENTS,
    url,
  });
  return created.secret ?? null;
}

/** Opens and expires a Checkout session shaped like the app's. */
async function checkCheckout(price: Stripe.Price) {
  const customer = await stripe.customers.create({
    email: "stripe-setup-check@rootedrussian.com",
    metadata: { rooted: "setup-check" },
  });
  try {
    const session = await stripe.checkout.sessions.create({
      cancel_url: `https://${domains.web}/premium`,
      customer: customer.id,
      customer_update: {},
      line_items: [{ price: price.id, quantity: 1 }],
      managed_payments: { enabled: true },
      mode: "subscription",
      subscription_data: { trial_period_days: TRIAL_DAYS },
      success_url: `https://${domains.web}/premium`,
    });
    await stripe.checkout.sessions.expire(session.id);
    console.error("checkout check: Managed Payments accepted the session");
  } finally {
    await stripe.customers.del(customer.id);
  }
}

const product = await premiumProduct();
const prices: Stripe.Price[] = [];
for (const spec of PRICES) {
  // oxlint-disable-next-line no-await-in-loop -- two prices, in order
  prices.push(await premiumPrice(product, spec));
}
console.error(
  `product ${product.id}; prices ${prices.map((price) => `${price.lookup_key} ${price.id}`).join(", ")}`
);
await portal(product, prices);
console.error("billing portal: default configuration set");

const secret = await webhook();
if (secret) {
  await writeFile(
    envFile,
    withVariable(envText, "STRIPE_WEBHOOK_SECRET", secret)
  );
  console.error(
    `webhook created; its secret is in .env.${stage}.local. Deploy ${stage} to use it.`
  );
} else {
  console.error("webhook already set up");
}

const [monthly] = prices;
if (monthly) {
  await checkCheckout(monthly);
}
