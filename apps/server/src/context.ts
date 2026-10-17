import type {
  AiPipeline,
  AudioPipeline,
  Context as ApiContext,
} from "@rooted-ru/api/context";
import type { Context as HonoContext } from "hono";

import { ENV } from "./env.server";
import { createAuth, getDb } from "./services";
import { textModel } from "./text-model";
import { audioStore, voiceConfig } from "./voice";

export interface CreateContextOptions {
  context: HonoContext;
}

/** The admin AI pipeline (plan M9), or null when the stage has no model key. */
function aiPipeline(): AiPipeline | null {
  const text = textModel(ENV);
  if (!text.chat) {
    return null;
  }
  return {
    async cancelBatch(batchId) {
      try {
        await text.batches?.cancel(batchId);
      } catch (error) {
        // Already ended: nothing left to bill.
        console.warn("batch cancel", batchId, error);
      }
    },
    model: text.label,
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

/** The word audio pipeline (plan M9). Always present: its voice may be null. */
function audioPipeline(): AudioPipeline {
  const config = voiceConfig(ENV);
  return {
    async start(runId) {
      const instance = await ENV.AUDIO_WORKFLOW.create({ params: { runId } });
      return instance.id;
    },
    async stop(instanceId) {
      try {
        const instance = await ENV.AUDIO_WORKFLOW.get(instanceId);
        await instance.terminate();
      } catch (error) {
        console.warn("workflow terminate", instanceId, error);
      }
    },
    store: audioStore(ENV.AUDIO_BUCKET),
    voice: config
      ? {
          model: config.model,
          provider: config.provider,
          style: config.style,
          voice: config.voice,
        }
      : null,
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
    audio: audioPipeline(),
    db,
    premiumEnforced: ENV.PREMIUM_ENFORCED === "true",
    session,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
