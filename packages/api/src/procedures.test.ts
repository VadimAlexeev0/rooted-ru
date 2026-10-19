import { call, ORPCError } from "@orpc/server";
import type { Database } from "@rooted-ru/db";
import { describe, expect, it } from "vitest";

import type { Context } from "./context";
import { adminProcedure } from "./index";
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

/** A db whose one user row is this, as the admin check reads it. */
const dbWithUser = (row: { role: string; banned: boolean }) =>
  ({
    select: () => ({
      from: () => ({ where: () => ({ get: () => Promise.resolve(row) }) }),
    }),
  }) as unknown as Database;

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
    // No entitlement rows: the stub db returns nothing.
    const empty = {
      select: () => ({ from: () => ({ where: () => Promise.resolve([]) }) }),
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
