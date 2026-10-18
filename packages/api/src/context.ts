import type { Session } from "@rooted-ru/auth";
import type { Database } from "@rooted-ru/db";

/** The admin AI pipeline's Workflows (plan M9), as the server wires them. */
export interface AiPipeline {
  /** The run label: model and thinking, e.g. "claude-haiku-5-5, thinking low". */
  model: string;
  /** Starts the enrichment Workflow for a run; returns its instance id. */
  startEnrich: (runId: number) => Promise<string>;
  /** Stops a run's Workflow instance, if it is still going. */
  stop: (instanceId: string) => Promise<void>;
  /** Cancels a run's message batch at the provider, so a stopped run stops billing. */
  cancelBatch: (batchId: string) => Promise<void>;
}

/** Where generated clips are kept (the audio R2 bucket). */
export interface AudioStore {
  put: (key: string, wav: Uint8Array) => Promise<void>;
  delete: (keys: string[]) => Promise<void>;
}

/** The word audio pipeline (plan M9): its voice, Workflow and storage. */
export interface AudioPipeline {
  /**
   * The voice runs use, or null while the stage has no TTS_PROVIDER: then
   * audio runs can't start, whatever keys exist.
   */
  voice: {
    provider: "google" | "replicate";
    model: string;
    voice: string;
    style: string | null;
  } | null;
  start: (runId: number) => Promise<string>;
  stop: (instanceId: string) => Promise<void>;
  store: AudioStore;
}

/** Payment providers the server can act on (plan M10). */
export interface Billing {
  /** Cancels the learner's live Stripe subscriptions at once. */
  cancelStripe: (userId: string) => Promise<void>;
}

/** Product analytics the server can act on: deleting a learner's data. */
export interface AnalyticsEraser {
  /** Deletes the learner's analytics person and events. */
  forget: (userId: string) => Promise<void>;
}

export interface Context {
  session: Session | null;
  db: Database;
  /**
   * Whether Premium features check the learner's entitlement. Off until
   * payments launch (plan M10), so nothing is locked behind a store that
   * can't sell yet.
   */
  premiumEnforced: boolean;
  /** Null (or absent) when the stage has no model key: runs can't start. */
  ai?: AiPipeline | null;
  /** Absent in tests that don't need it. */
  audio?: AudioPipeline | null;
  /** Null (or absent) on stages without Stripe keys. */
  billing?: Billing | null;
  /** Null (or absent) on stages without a PostHog personal key. */
  analytics?: AnalyticsEraser | null;
}
