import { ORPCError, os } from "@orpc/server";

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

const requireAdmin = o.middleware(({ context, next }) => {
  if (context.session?.user.role !== "admin") {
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
