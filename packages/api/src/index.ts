import { ORPCError, os } from "@orpc/server";
import { user } from "@rooted-ru/db/schema/auth";
import { eq } from "drizzle-orm";

import { requirePremium } from "./billing/entitlement";
import type { Context } from "./context";

export const o = os.$context<Context>();

export const publicProcedure = o;

const requireAuth = o.middleware(({ context, next }) => {
  if (!context.session?.user) {
    throw new ORPCError("UNAUTHORIZED");
  }
  return next({
    context: {
      session: context.session,
    },
  });
});

export const protectedProcedure = publicProcedure.use(requireAuth);

// The role comes from the database, not the session: the session may be
// the cookie cache's copy, up to five minutes old, and a demoted or banned
// admin must lose access at once.
const requireAdmin = o.middleware(async ({ context, next }) => {
  const userId = context.session?.user.id;
  const row = userId
    ? await context.db
        .select({ banned: user.banned, role: user.role })
        .from(user)
        .where(eq(user.id, userId))
        .get()
    : undefined;
  if (row?.role !== "admin" || row.banned) {
    throw new ORPCError("FORBIDDEN");
  }
  return next();
});

export const adminProcedure = protectedProcedure.use(requireAdmin);

/**
 * A Premium-only procedure (spec §8). Checks the server-side entitlement
 * once payments are enforced; until then it behaves like `protected`.
 */
export const entitledProcedure = protectedProcedure.use(
  async ({ context, next }) => {
    await requirePremium(context, context.session.user.id, new Date());
    return next();
  }
);
