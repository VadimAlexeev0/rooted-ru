import { ORPCError } from "@orpc/server";
import type { Database } from "@rooted-ru/db";
import { entitlement } from "@rooted-ru/db/schema/billing";
import type {
  ENTITLEMENT_SOURCES,
  ENTITLEMENT_STATUSES,
} from "@rooted-ru/db/schema/billing";
import { and, eq } from "drizzle-orm";

import type { Context } from "../context";

// Rooted Premium on the server (plan §6, spec §8). Entitlements are written
// by store webhooks (RevenueCat now; Stripe arrives with its keys) or an
// admin grant, and read here. Core study is never gated: only the extras
// in spec §8 check `requirePremium`.

export type EntitlementSource = (typeof ENTITLEMENT_SOURCES)[number];
export type EntitlementStatus = (typeof ENTITLEMENT_STATUSES)[number];

export interface PremiumStatus {
  premium: boolean;
  /** Where the active entitlement came from, if any. */
  source: EntitlementSource | null;
  /** When it ends; null for open-ended or none. */
  expiresAt: Date | null;
  trial: boolean;
}

const NONE: PremiumStatus = {
  expiresAt: null,
  premium: false,
  source: null,
  trial: false,
};

/** The learner's best live entitlement: the one that lasts longest. */
export async function premiumStatus(
  db: Database,
  userId: string,
  now: Date
): Promise<PremiumStatus> {
  const rows = await db
    .select()
    .from(entitlement)
    .where(eq(entitlement.userId, userId));
  let best: PremiumStatus = NONE;
  for (const row of rows) {
    const live =
      row.status !== "expired" &&
      (row.expiresAt === null || row.expiresAt.getTime() > now.getTime());
    if (!live) {
      continue;
    }
    const longer =
      !best.premium ||
      row.expiresAt === null ||
      (best.expiresAt !== null &&
        row.expiresAt.getTime() > best.expiresAt.getTime());
    if (longer) {
      best = {
        expiresAt: row.expiresAt,
        premium: true,
        source: row.source,
        trial: row.status === "trialing",
      };
    }
  }
  return best;
}

export interface EntitlementWrite {
  userId: string;
  source: EntitlementSource;
  status: EntitlementStatus;
  productId?: string | null;
  expiresAt?: Date | null;
}

/** Records the latest word from a store (or admin) for one learner. */
export async function setEntitlement(
  db: Database,
  write: EntitlementWrite,
  now: Date
): Promise<void> {
  const values = {
    expiresAt: write.expiresAt ?? null,
    productId: write.productId ?? null,
    source: write.source,
    status: write.status,
    updatedAt: now,
    userId: write.userId,
  };
  await db
    .insert(entitlement)
    .values(values)
    .onConflictDoUpdate({
      set: {
        expiresAt: values.expiresAt,
        productId: values.productId,
        status: values.status,
        updatedAt: now,
      },
      target: [entitlement.userId, entitlement.source],
    });
}

/** Ends one source's entitlement now (an admin revoke). */
export async function endEntitlement(
  db: Database,
  userId: string,
  source: EntitlementSource,
  now: Date
): Promise<void> {
  await db
    .update(entitlement)
    .set({
      expiresAt: now,
      status: "expired",
      updatedAt: now,
    })
    .where(and(eq(entitlement.userId, userId), eq(entitlement.source, source)));
}

/**
 * Throws PREMIUM_REQUIRED (402) unless the learner has Premium. While
 * `premiumEnforced` is off (before payments launch) everything is open.
 */
export async function requirePremium(
  context: Pick<Context, "db" | "premiumEnforced">,
  userId: string,
  now: Date
): Promise<void> {
  if (!context.premiumEnforced) {
    return;
  }
  const status = await premiumStatus(context.db, userId, now);
  if (!status.premium) {
    throw new ORPCError("PREMIUM_REQUIRED", {
      message: "This is part of Rooted Premium.",
      status: 402,
    });
  }
}

/** Whether Premium extras are open to this learner right now. */
export async function hasExtras(
  context: Pick<Context, "db" | "premiumEnforced">,
  userId: string,
  now: Date
): Promise<boolean> {
  if (!context.premiumEnforced) {
    return true;
  }
  const status = await premiumStatus(context.db, userId, now);
  return status.premium;
}
