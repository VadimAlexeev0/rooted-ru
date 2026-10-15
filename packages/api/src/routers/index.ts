import type { RouterClient } from "@orpc/server";

import { protectedProcedure, publicProcedure } from "../index";
import { collectionsRouter } from "./collections";
import { sourcesRouter } from "./sources";
import { studyRouter } from "./study";
import { wordsRouter } from "./words";

export const appRouter = {
  collections: collectionsRouter,
  healthCheck: publicProcedure.handler(() => "OK" as const),
  me: protectedProcedure.handler(({ context }) => ({
    email: context.session.user.email,
    id: context.session.user.id,
    isAnonymous: context.session.user.isAnonymous ?? false,
    name: context.session.user.name,
  })),
  sources: sourcesRouter,
  study: studyRouter,
  words: wordsRouter,
};

export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
