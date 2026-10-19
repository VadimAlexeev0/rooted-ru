import { call, ORPCError } from "@orpc/server";
import { TWO_FACTOR_REQUIRED } from "@rooted-ru/auth/guards";
import type { Database } from "@rooted-ru/db";
import { describe, expect, it } from "vitest";

import type { Context } from "./context";
import { adminProcedure, protectedProcedure, readProcedure } from "./index";
import { appRouter } from "./routers/index";

const db = {} as Database;

function sessionFor(user: Partial<NonNullable<Context["session"]>["user"]>) {
  return {
    session: {},
    user: {
      email: "learner@example.com",
      id: "user_1",
      name: "Learner",
      ...user,
    },
  } as NonNullable<Context["session"]>;
}

const adminOnly = adminProcedure.handler(() => "ok");

/** A db whose every one-row select finds this row (or none). */
function dbReturning(row: unknown) {
  const query = {
    from: () => query,
    get: () => Promise.resolve(row),
    innerJoin: () => query,
    where: () => query,
  };
  return { select: () => query } as unknown as Database;
}

const dbWithUser = (row: {
  role: string;
  banned: boolean;
  twoFactorEnabled?: boolean;
}) => dbReturning({ twoFactorEnabled: true, ...row });

/** Context for a learner whose session is still there, or has ended. */
const learnerContext = (live: boolean) => ({
  db: dbReturning(live ? { id: "session_1" } : undefined),
  premiumEnforced: false,
  session: sessionFor({}),
});

describe("procedures", () => {
  it("answers the health check without a session", async () => {
    await expect(
      call(appRouter.healthCheck, undefined, {
        context: { db, premiumEnforced: false, session: null },
      })
    ).resolves.toBe("OK");
  });

  it("rejects protected procedures without a session", async () => {
    await expect(
      call(appRouter.me, undefined, {
        context: { db, premiumEnforced: false, session: null },
      })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("refuses a write on an ended session before it runs", async () => {
    let ran = false;
    const write = protectedProcedure.handler(() => {
      ran = true;
      return "ok";
    });
    await expect(
      call(write, undefined, { context: learnerContext(false) })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(ran).toBe(false);
    await expect(
      call(write, undefined, { context: learnerContext(true) })
    ).resolves.toBe("ok");
  });

  it("withholds a read from an ended session", async () => {
    const read = readProcedure.handler(() => "data");
    await expect(
      call(read, undefined, { context: learnerContext(false) })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      call(read, undefined, { context: learnerContext(true) })
    ).resolves.toBe("data");
  });

  it("forbids admin procedures for non-admins", async () => {
    // The session may be the cookie cache's stale copy: the database decides.
    const result = call(adminOnly, undefined, {
      context: {
        db: dbWithUser({ banned: false, role: "user" }),
        premiumEnforced: false,
        session: sessionFor({ role: "admin" }),
      },
    });
    await expect(result).rejects.toBeInstanceOf(ORPCError);
    await expect(result).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("forbids admin procedures for banned admins", async () => {
    await expect(
      call(adminOnly, undefined, {
        context: {
          db: dbWithUser({ banned: true, role: "admin" }),
          premiumEnforced: false,
          session: sessionFor({ role: "admin" }),
        },
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("forbids admin procedures until two-factor sign-in is on", async () => {
    await expect(
      call(adminOnly, undefined, {
        context: {
          db: dbWithUser({
            banned: false,
            role: "admin",
            twoFactorEnabled: false,
          }),
          premiumEnforced: false,
          session: sessionFor({ role: "admin" }),
        },
      })
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: TWO_FACTOR_REQUIRED,
    });
  });

  it("allows admin procedures for admins", async () => {
    await expect(
      call(adminOnly, undefined, {
        context: {
          db: dbWithUser({ banned: false, role: "admin" }),
          premiumEnforced: false,
          session: sessionFor({ role: "user" }),
        },
      })
    ).resolves.toBe("ok");
  });
});

describe("premium gating", () => {
  it("closes Premium extras when enforced and the learner has none", async () => {
    // No entitlement rows: the stub db returns nothing, but the session is
    // still there.
    const empty = {
      select: () => ({
        from: () => ({
          where: () =>
            Object.assign(Promise.resolve([]), {
              get: () => Promise.resolve({ id: "session_1" }),
            }),
        }),
      }),
    } as unknown as typeof db;
    await expect(
      call(
        appRouter.practice.round,
        { mode: "match" },
        {
          context: {
            db: empty,
            premiumEnforced: true,
            session: sessionFor({}),
          },
        }
      )
    ).rejects.toMatchObject({ code: "PREMIUM_REQUIRED", status: 402 });
  });
});
