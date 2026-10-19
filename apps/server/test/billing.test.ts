import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { signUp } from "./accounts";

// Rooted Premium plumbing (M10): billing status, the RevenueCat webhook and
// admin grants. Gating is off in tests (PREMIUM_ENFORCED=false).

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";
const SECRET = "test-revenuecat-secret";

let admin = "";
let learner = "";
let learnerId = "";

function post(
  pathname: string,
  json: unknown,
  headers: Record<string, string> = {}
) {
  return exports.default.fetch(`${BASE}${pathname}`, {
    body: JSON.stringify(pathname.startsWith("/rpc/") ? { json } : json),
    headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers },
    method: "POST",
  });
}

async function signIn(): Promise<string> {
  const response = await signUp();
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((value: string) => value.split(";")[0])
    .join("; ");
}

async function call<T>(cookie: string, path: string, json: unknown = {}) {
  const response = await post(`/rpc/${path}`, json, { Cookie: cookie });
  const body = (await response.json()) as { json: unknown };
  expect(response.status, JSON.stringify(body.json)).toBe(200);
  return body.json as T;
}

interface Status {
  premium: boolean;
  source: string | null;
  trial: boolean;
  enforced: boolean;
  expiresAt: string | null;
  checkout: boolean;
  trialAvailable: boolean;
}

function webhook(event: unknown, secret = SECRET) {
  return post(
    "/api/billing/revenuecat",
    { event },
    { Authorization: `Bearer ${secret}` }
  );
}

beforeAll(async () => {
  admin = await signIn();
  learner = await signIn();
  const adminMe = await call<{ id: string }>(admin, "me");
  await env.DB.prepare(
    "update user set role = 'admin', two_factor_enabled = 1 where id = ?"
  )
    .bind(adminMe.id)
    .run();
  const learnerMe = await call<{ id: string }>(learner, "me");
  learnerId = learnerMe.id;
});

describe("billing", () => {
  it("starts without Premium, not enforced", async () => {
    expect(await call<Status>(learner, "billing/status")).toMatchObject({
      checkout: true,
      enforced: false,
      premium: false,
      source: null,
      trialAvailable: true,
    });
  });

  it("refuses a webhook without the secret", async () => {
    const response = await webhook(
      { app_user_id: learnerId, type: "INITIAL_PURCHASE" },
      "wrong"
    );
    expect(response.status).toBe(401);
  });

  it("applies RevenueCat purchases and expirations", async () => {
    const later = Date.now() + 7 * 86_400_000;
    const trial = await webhook({
      app_user_id: learnerId,
      expiration_at_ms: later,
      period_type: "TRIAL",
      product_id: "premium_annual",
      type: "INITIAL_PURCHASE",
    });
    expect(await trial.json()).toEqual({ result: "applied" });
    expect(await call<Status>(learner, "billing/status")).toMatchObject({
      premium: true,
      source: "revenuecat",
      trial: true,
    });

    await webhook({
      app_user_id: learnerId,
      expiration_at_ms: Date.now() - 1000,
      product_id: "premium_annual",
      type: "EXPIRATION",
    });
    // Premium once means no second free trial, from any store.
    expect(await call<Status>(learner, "billing/status")).toMatchObject({
      premium: false,
      trialAvailable: false,
    });
  });

  it("ignores events for unknown users and tests", async () => {
    const unknown = await webhook({
      app_user_id: "nobody",
      type: "INITIAL_PURCHASE",
    });
    expect(await unknown.json()).toEqual({ result: "ignored" });
    const test = await webhook({ app_user_id: learnerId, type: "TEST" });
    expect(await test.json()).toEqual({ result: "ignored" });
  });

  it("lets admins grant and revoke Premium", async () => {
    const denied = await post(
      "/rpc/admin/learners/grantPremium",
      { userId: learnerId },
      { Cookie: learner }
    );
    expect(denied.status).toBe(403);
    const past = await post(
      "/rpc/admin/learners/grantPremium",
      { expiresAt: new Date(Date.now() - 1000), userId: learnerId },
      { Cookie: admin }
    );
    expect(past.status).toBe(400);

    expect(
      await call<Status>(admin, "admin/learners/grantPremium", {
        userId: learnerId,
      })
    ).toMatchObject({ expiresAt: null, premium: true, source: "admin" });
    expect(
      await call<{ premium: Status }>(admin, "admin/learners/get", {
        userId: learnerId,
      })
    ).toMatchObject({ premium: { premium: true } });

    expect(
      await call<Status>(admin, "admin/learners/revokePremium", {
        userId: learnerId,
      })
    ).toMatchObject({ premium: false });
    expect(await call<Status>(learner, "billing/status")).toMatchObject({
      premium: false,
    });
  });
});
