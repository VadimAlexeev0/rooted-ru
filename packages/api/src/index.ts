import { ORPCError, os } from "@orpc/server";
import { TWO_FACTOR_REQUIRED } from "@rooted-ru/auth/guards";
import { session, user } from "@rooted-ru/db/schema/auth";
import { and, eq, gt } from "drizzle-orm";

import { requirePremium } from "./billing/entitlement";
import type { Context } from "./context";

export const o = os.$context<Context>();

export const publicProcedure = o;

type SignedIn = NonNullable<Context["session"]>;

function signedIn(context: Context): SignedIn {
  if (!context.session?.user) {
    throw new ORPCError("UNAUTHORIZED");
  }
  return context.session;
}

/**
 * Whether the call's session still exists. The session may be the cookie
 * cache's copy (packages/auth), up to five minutes old, so it can outlive
 * its end from Devices, a password reset, a ban or account deletion. One
 * lookup on the unique token.
 */
async function sessionLive(context: Context, current: SignedIn) {
  const row = await context.db
    .select({ id: session.id })
    .from(session)
    .where(
      and(
        eq(session.token, current.session.token),
        gt(session.expiresAt, new Date())
      )
    )
    .get();
  return row !== undefined;
}

/**
 * Signed in, with the session checked before the procedure runs: a device
 * whose session has ended changes nothing. The default for anything that
 * writes.
 */
export const protectedProcedure = publicProcedure.use(
  async ({ context, next }) => {
    const current = signedIn(context);
    if (!(await sessionLive(context, current))) {
      throw new ORPCError("UNAUTHORIZED");
    }
    return next({ context: { session: current } });
  }
);

/**
 * Signed in, for procedures that only read. The session check runs
 * alongside the procedure instead of before it, so it adds no wait, and an
 * ended session gets no data back.
 */
export const readProcedure = publicProcedure.use(async ({ context, next }) => {
  const current = signedIn(context);
  const [result, live] = await Promise.allSettled([
    // oxlint-disable-next-line node/callback-return -- the session check decides what goes back
    next({ context: { session: current } }),
    sessionLive(context, current),
  ]);
  // Checked first: a read can fail because the account is gone.
  if (live.status === "fulfilled" && !live.value) {
    throw new ORPCError("UNAUTHORIZED");
  }
  if (result.status === "rejected") {
    throw result.reason;
  }
  if (live.status === "rejected") {
    throw live.reason;
  }
  return result.value;
});

/**
 * Admins only, with two-factor sign-in on. The role and the session come
 * from the database in one query, not from the session, which may be the
 * cookie cache's copy: a demoted or banned admin loses access at once.
 */
export const adminProcedure = publicProcedure.use(async ({ context, next }) => {
  const current = signedIn(context);
  const row = await context.db
    .select({
      banned: user.banned,
      role: user.role,
      twoFactorEnabled: user.twoFactorEnabled,
    })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .where(
      and(
        eq(session.token, current.session.token),
        gt(session.expiresAt, new Date())
      )
    )
    .get();
  if (!row) {
    throw new ORPCError("UNAUTHORIZED");
  }
  if (row.role !== "admin" || row.banned) {
    throw new ORPCError("FORBIDDEN");
  }
  if (!row.twoFactorEnabled) {
    throw new ORPCError("FORBIDDEN", { message: TWO_FACTOR_REQUIRED });
  }
  return next({ context: { session: current } });
});

/**
 * A Premium-only read (spec §8). Checks the server-side entitlement once
 * payments are enforced; until then it behaves like `read`.
 */
export const entitledReadProcedure = readProcedure.use(
  async ({ context, next }) => {
    await requirePremium(context, context.session.user.id, new Date());
    return next();
  }
);
