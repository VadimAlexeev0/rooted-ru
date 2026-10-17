import { and, eq } from "drizzle-orm";

import type { Database } from "./index";
import { entitlement } from "./schema/billing";
import type {
  ENTITLEMENT_SOURCES,
  ENTITLEMENT_STATUSES,
} from "./schema/billing";

// Rooted Premium entitlements (plan §6, spec §8): one row per learner and
// source, written by store webhooks (Stripe through Better Auth, RevenueCat)
// or an admin grant. Lives here so the auth package's Stripe hooks and the
// API share one writer.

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
