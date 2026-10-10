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

describe("procedures", () => {
  it("answers the health check without a session", async () => {
    await expect(
      call(appRouter.healthCheck, undefined, { context: { db, session: null } })
    ).resolves.toBe("OK");
  });

  it("rejects protected procedures without a session", async () => {
    await expect(
      call(appRouter.me, undefined, { context: { db, session: null } })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("reports anonymous learners", async () => {
    const result = await call(appRouter.me, undefined, {
      context: { db, session: sessionFor({ isAnonymous: true }) },
    });
    expect(result.isAnonymous).toBe(true);
  });

  it("forbids admin procedures for non-admins", async () => {
    const result = call(adminOnly, undefined, {
      context: { db, session: sessionFor({ role: "user" }) },
    });
    await expect(result).rejects.toBeInstanceOf(ORPCError);
    await expect(result).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("allows admin procedures for admins", async () => {
    await expect(
      call(adminOnly, undefined, {
        context: { db, session: sessionFor({ role: "admin" }) },
      })
    ).resolves.toBe("ok");
  });
});
