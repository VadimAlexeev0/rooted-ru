import { sql } from "drizzle-orm";
import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

import { user } from "./auth";

// Rooted Premium (plan M10, spec §8). One server-side entitlement per
// learner and source: Stripe on web, RevenueCat on native, or an admin
// grant. The API checks it; clients only ever display it.

export const ENTITLEMENT_SOURCES = ["stripe", "revenuecat", "admin"] as const;
export const ENTITLEMENT_STATUSES = ["active", "trialing", "expired"] as const;

export const entitlement = sqliteTable(
  "entitlement",
  {
    /** When access ends; null for an open-ended grant. */
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    /** The store's product id, e.g. "rooted_premium_yearly". */
    productId: text("product_id"),
    source: text("source", { enum: ENTITLEMENT_SOURCES }).notNull(),
    status: text("status", { enum: ENTITLEMENT_STATUSES }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.source] })]
);
