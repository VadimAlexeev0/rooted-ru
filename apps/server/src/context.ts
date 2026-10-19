import type {
  AiPipeline,
  AudioPipeline,
  Billing,
  Context as ApiContext,
} from "@rooted-ru/api/context";
import { expiredSessionCache } from "@rooted-ru/auth";
import {
  cancelStripeSubscriptions,
  stripeClient,
} from "@rooted-ru/auth/stripe";
import type { Database } from "@rooted-ru/db";
import type { Context as HonoContext } from "hono";

import { ENV } from "./env.server";
import { posthogEraser } from "./posthog";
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

/** Stripe actions for the API, or null on stages without a Stripe key. */
function billing(db: Database): Billing | null {
  const key = (ENV as { STRIPE_SECRET_KEY?: string }).STRIPE_SECRET_KEY;
  if (!key) {
    return null;
  }
  return {
    cancelStripe: (userId: string) =>
      cancelStripeSubscriptions(stripeClient(key), db, userId),
  };
}

export interface RequestContext {
  api: ApiContext;
  /**
   * Cookies Better Auth set while reading the session: a fresh session
   * cache after a database lookup, or a cleared session. The response
   * passes them on, so the cache renews on API calls too, not only when
   * the app asks /get-session.
   */
  cookies: string[];
  /** Drops the session cache cookie, for a 401 on a cached session. */
  expiredCache: string;
}

export async function createContext({
  context,
}: CreateContextOptions): Promise<RequestContext> {
  const db = getDb();
  const auth = createAuth(db);
  const { headers, response: session } = await auth.api.getSession({
    headers: context.req.raw.headers,
    returnHeaders: true,
  });
  return {
    api: {
      ai: aiPipeline(),
      analytics: posthogEraser(),
      audio: audioPipeline(),
      billing: billing(db),
      db,
      premiumEnforced: ENV.PREMIUM_ENFORCED === "true",
      session,
    },
    cookies: headers.getSetCookie(),
    expiredCache: expiredSessionCache(auth),
  };
}
