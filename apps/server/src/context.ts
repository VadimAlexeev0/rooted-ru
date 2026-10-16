import type { AiPipeline, Context as ApiContext } from "@rooted-ru/api/context";
import type { Context as HonoContext } from "hono";

import { ENV } from "./env.server";
import { createAuth, getDb } from "./services";

export interface CreateContextOptions {
  context: HonoContext;
}

/** The admin AI pipeline (plan M9), or null when the stage has no model key. */
function aiPipeline(): AiPipeline | null {
  if (!(ENV as { DEEPSEEK_API_KEY?: string }).DEEPSEEK_API_KEY) {
    return null;
  }
  return {
    // Shown in /admin and kept on each run, so costs can be compared.
    model: `${ENV.AI_MODEL || "deepseek-flash"}, thinking ${ENV.AI_REASONING || "low"}`,
    async startEnrich(runId) {
      const instance = await ENV.ENRICH_WORKFLOW.create({ params: { runId } });
      return instance.id;
    },
    async stop(instanceId) {
      try {
        const instance = await ENV.ENRICH_WORKFLOW.get(instanceId);
        await instance.terminate();
      } catch (error) {
        // Already finished or gone: the run row is what /admin reads.
        console.warn("workflow terminate", instanceId, error);
      }
    },
  };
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
    ai: aiPipeline(),
    db,
    premiumEnforced: ENV.PREMIUM_ENFORCED === "true",
    session,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
