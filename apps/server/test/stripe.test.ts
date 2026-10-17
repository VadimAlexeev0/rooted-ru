import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

// Stripe on web (M10): the Better Auth plugin's webhook keeps the learner's
// `stripe` entitlement in step, and checkout is refused to guests and to
// learners with Premium elsewhere. Nothing here reaches Stripe.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";
const WEBHOOK_SECRET = "whsec_test_secret";
const CUSTOMER = "cus_test_learner";
const DAY = 86_400;

let learner = "";
let learnerId = "";

function post(
  pathname: string,
  body: string,
  headers: Record<string, string> = {}
) {
  return exports.default.fetch(`${BASE}${pathname}`, {
    body,
    headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers },
    method: "POST",
  });
}

function cookieOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value: string) => value.split(";")[0])
    .join("; ");
}

async function call<T>(cookie: string, path: string, json: unknown = {}) {
  const response = await post(`/rpc/${path}`, JSON.stringify({ json }), {
    Cookie: cookie,
  });
  const body = (await response.json()) as { json: unknown };
  expect(response.status, JSON.stringify(body.json)).toBe(200);
  return body.json as T;
}

/** Stripe's signature header: HMAC-SHA256 of "<t>.<payload>". */
async function signature(payload: string): Promise<string> {
  const t = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(WEBHOOK_SECRET),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${t}.${payload}`)
  );
  const hex = [...new Uint8Array(mac)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `t=${t},v1=${hex}`;
}

function stripeSubscription(status: string, periodEnd: number) {
  const now = Math.floor(Date.now() / 1000);
  return {
    cancel_at: null,
    cancel_at_period_end: false,
    canceled_at: null,
    customer: CUSTOMER,
    ended_at: null,
    id: "sub_test_1",
    items: {
      data: [
        {
          current_period_end: periodEnd,
          current_period_start: now,
          price: {
            id: "price_test_monthly",
            lookup_key: "rooted_premium_monthly",
            recurring: { interval: "month" },
          },
          quantity: 1,
        },
      ],
    },
    metadata: {},
    object: "subscription",
    schedule: null,
    status,
    trial_end: status === "trialing" ? periodEnd : null,
    trial_start: status === "trialing" ? now : null,
  };
}

async function send(type: string, object: unknown, sign = true) {
  const payload = JSON.stringify({
    data: { object },
    id: `evt_${crypto.randomUUID()}`,
    object: "event",
    type,
  });
  return post("/api/auth/stripe/webhook", payload, {
    "stripe-signature": sign ? await signature(payload) : "t=1,v1=bad",
  });
}

interface Status {
  premium: boolean;
  source: string | null;
  trial: boolean;
}

beforeAll(async () => {
  const signUp = await post(
    "/api/auth/sign-up/email",
    JSON.stringify({
      email: "stripe-learner@example.com",
      name: "Stripe Learner",
      password: "correct horse battery",
    })
  );
  expect(signUp.status).toBe(200);
  learner = cookieOf(signUp);
  const me = await call<{ id: string }>(learner, "me");
  learnerId = me.id;
  await env.DB.prepare("update user set stripe_customer_id = ? where id = ?")
    .bind(CUSTOMER, learnerId)
    .run();
});

describe("stripe", () => {
  it("refuses an unsigned webhook", async () => {
    const now = Math.floor(Date.now() / 1000);
    const response = await send(
      "customer.subscription.created",
      stripeSubscription("active", now + 30 * DAY),
      false
    );
    expect(response.status).toBe(400);
    expect(await call<Status>(learner, "billing/status")).toMatchObject({
      premium: false,
    });
  });

  it("follows a subscription from trial to paid to cancelled", async () => {
    const now = Math.floor(Date.now() / 1000);
    const created = await send(
      "customer.subscription.created",
      stripeSubscription("trialing", now + 7 * DAY)
    );
    expect(created.status).toBe(200);
    expect(await call<Status>(learner, "billing/status")).toMatchObject({
      premium: true,
      source: "stripe",
      trial: true,
    });

    await send(
      "customer.subscription.updated",
      stripeSubscription("active", now + 30 * DAY)
    );
    expect(await call<Status>(learner, "billing/status")).toMatchObject({
      premium: true,
      source: "stripe",
      trial: false,
    });

    await send(
      "customer.subscription.deleted",
      stripeSubscription("canceled", now)
    );
    expect(await call<Status>(learner, "billing/status")).toMatchObject({
      premium: false,
    });
  });

  it("refuses checkout to a guest", async () => {
    const guest = cookieOf(
      await post("/api/auth/sign-in/anonymous", JSON.stringify({}))
    );
    const response = await post(
      "/api/auth/subscription/upgrade",
      JSON.stringify({ cancelUrl: "/", plan: "premium", successUrl: "/" }),
      { Cookie: guest }
    );
    expect(response.status).toBe(403);
  });

  it("refuses checkout with Premium from the app store", async () => {
    await env.DB.prepare(
      "insert into entitlement (user_id, source, status, expires_at) values (?, 'revenuecat', 'active', ?)"
    )
      .bind(learnerId, Date.now() + 30 * DAY * 1000)
      .run();
    const response = await post(
      "/api/auth/subscription/upgrade",
      JSON.stringify({ cancelUrl: "/", plan: "premium", successUrl: "/" }),
      { Cookie: learner }
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      message: "You already have Premium through the app store.",
    });
  });
});
