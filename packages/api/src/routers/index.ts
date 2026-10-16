import type { RouterClient } from "@orpc/server";

import { premiumStatus } from "../billing/entitlement";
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
    /** Premium for the signed-in learner, and whether it is enforced yet. */
    status: protectedProcedure.handler(async ({ context }) => ({
      ...(await premiumStatus(context.db, context.session.user.id, new Date())),
      enforced: context.premiumEnforced,
    })),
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
