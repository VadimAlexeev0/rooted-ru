import { ORPCError } from "@orpc/server";
import type { RouterClient } from "@orpc/server";
import { user } from "@rooted-ru/db/schema/auth";
import { eq } from "drizzle-orm";

import { hadPremium, premiumStatus } from "../billing/entitlement";
import { protectedProcedure, publicProcedure } from "../index";
import { adminRouter } from "./admin";
import { collectionsRouter } from "./collections";
import { practiceRouter } from "./practice";
import { profileRouter, progressRouter } from "./profile";
import { sourcesRouter } from "./sources";
import { studyRouter } from "./study";
import { wordsRouter } from "./words";

export const appRouter = {
  admin: adminRouter,
  billing: {
    /**
     * Premium for the signed-in learner, whether it is enforced yet, whether
     * this stage sells it on web, and whether a free trial is still open.
     */
    status: protectedProcedure.handler(async ({ context }) => {
      const userId = context.session.user.id;
      const [status, had] = await Promise.all([
        premiumStatus(context.db, userId, new Date()),
        hadPremium(context.db, userId),
      ]);
      return {
        ...status,
        checkout: Boolean(context.billing),
        enforced: context.premiumEnforced,
        trialAvailable: !had,
      };
    }),
  },
  collections: collectionsRouter,
  healthCheck: publicProcedure.handler(() => "OK" as const),
  // From the database, not the session, which may be the cookie cache's
  // copy: who the learner is now, whether admin, or gone.
  me: protectedProcedure.handler(async ({ context }) => {
    const row = await context.db
      .select({
        email: user.email,
        id: user.id,
        name: user.name,
        role: user.role,
      })
      .from(user)
      .where(eq(user.id, context.session.user.id))
      .get();
    if (!row) {
      throw new ORPCError("UNAUTHORIZED");
    }
    return {
      email: row.email,
      id: row.id,
      isAdmin: row.role === "admin",
      name: row.name,
    };
  }),
  practice: practiceRouter,
  profile: profileRouter,
  progress: progressRouter,
  sources: sourcesRouter,
  study: studyRouter,
  words: wordsRouter,
};

export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
