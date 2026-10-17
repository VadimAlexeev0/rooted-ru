import type { RouterClient } from "@orpc/server";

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
  me: protectedProcedure.handler(({ context }) => ({
    email: context.session.user.email,
    id: context.session.user.id,
    isAdmin: context.session.user.role === "admin",
    isAnonymous: context.session.user.isAnonymous ?? false,
    name: context.session.user.name,
  })),
  practice: practiceRouter,
  profile: profileRouter,
  progress: progressRouter,
  sources: sourcesRouter,
  study: studyRouter,
  words: wordsRouter,
};

export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
