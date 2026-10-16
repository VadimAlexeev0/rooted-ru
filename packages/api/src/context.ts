import type { Session } from "@rooted-ru/auth";
import type { Database } from "@rooted-ru/db";

/** The admin AI pipeline's Workflows (plan M9), as the server wires them. */
export interface AiPipeline {
  /** The text model runs use, e.g. "deepseek-flash". */
  model: string;
  /** Starts the enrichment Workflow for a run; returns its instance id. */
  startEnrich: (runId: number) => Promise<string>;
  /** Stops a run's Workflow instance, if it is still going. */
  stop: (instanceId: string) => Promise<void>;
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
}
