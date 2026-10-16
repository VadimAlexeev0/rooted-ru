import type { Context as ApiContext } from "@rooted-ru/api/context";
import type { Context as HonoContext } from "hono";

import { ENV } from "./env.server";
import { createAuth, getDb } from "./services";

export interface CreateContextOptions {
  context: HonoContext;
}

export async function createContext({
  context,
}: CreateContextOptions): Promise<ApiContext> {
  const db = getDb();
  const auth = createAuth(db);
  const session = await auth.api.getSession({
    headers: context.req.raw.headers,
  });
  return {
    db,
    premiumEnforced: ENV.PREMIUM_ENFORCED === "true",
    session,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
