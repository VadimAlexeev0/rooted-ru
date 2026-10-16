import { applyRevenueCatEvent } from "@rooted-ru/api/billing/revenuecat";
import type { RevenueCatEvent } from "@rooted-ru/api/billing/revenuecat";
import type { Context } from "hono";

import { ENV } from "./env.server";
import { getDb } from "./services";

// Store webhooks (plan M10). RevenueCat sends the Authorization header set
// in its dashboard; the route stays dark until that secret is configured.

/** The shared secret, if this stage has one. */
function webhookSecret(): string | undefined {
  const secret = (ENV as { REVENUECAT_WEBHOOK_SECRET?: string })
    .REVENUECAT_WEBHOOK_SECRET;
  return secret || undefined;
}

/** Constant-time compare, so the secret can't be guessed byte by byte. */
function sameSecret(given: string, expected: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(given);
  const b = encoder.encode(expected);
  if (a.byteLength !== b.byteLength) {
    return false;
  }
  return crypto.subtle.timingSafeEqual(a, b);
}

export async function revenueCatWebhook(c: Context) {
  const secret = webhookSecret();
  if (!secret) {
    return c.notFound();
  }
  const header = c.req.header("Authorization") ?? "";
  const given = header.replace(/^Bearer\s+/iu, "");
  if (!sameSecret(given, secret)) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const body = (await c.req.json().catch(() => null)) as {
    event?: RevenueCatEvent;
  } | null;
  if (!body?.event || typeof body.event.type !== "string") {
    return c.json({ error: "bad request" }, 400);
  }
  const result = await applyRevenueCatEvent(getDb(), body.event, new Date());
  return c.json({ result });
}
