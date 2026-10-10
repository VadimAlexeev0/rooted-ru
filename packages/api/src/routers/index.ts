import type { RouterClient } from "@orpc/server";

import { protectedProcedure, publicProcedure } from "../index";

export const appRouter = {
  healthCheck: publicProcedure.handler(() => "OK" as const),
  me: protectedProcedure.handler(({ context }) => ({
    email: context.session.user.email,
    id: context.session.user.id,
    isAnonymous: context.session.user.isAnonymous ?? false,
    name: context.session.user.name,
  })),
};

export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
