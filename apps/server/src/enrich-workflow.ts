import {
  BATCH_WORDS,
  enrichBatch,
  finishRun,
  recordFailed,
  runPlan,
  runStatus,
} from "@rooted-ru/api/ai/enrich";
import {
  DEFAULT_MODEL,
  deepseekChat,
  reasoningOf,
} from "@rooted-ru/api/ai/model";
import { chunks } from "@rooted-ru/api/study/plan";
import { createDb } from "@rooted-ru/db";
import { WorkflowEntrypoint } from "cloudflare:workers";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";

// The enrichment run (plan M9, §8): one Workflow instance per run, started
// from /admin. Each batch of words is one durable step, so a run survives
// deploys and restarts and resumes where it stopped. Steps run a few at a
// time; a cancel from /admin is seen at the next batch.

export interface EnrichParams {
  runId: number;
}

/** Batches in flight at once. */
const PARALLEL = 4;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export class EnrichWorkflow extends WorkflowEntrypoint<Env, EnrichParams> {
  async run(event: Readonly<WorkflowEvent<EnrichParams>>, step: WorkflowStep) {
    const { runId } = event.payload;
    const db = createDb(this.env);
    const apiKey = (this.env as { DEEPSEEK_API_KEY?: string }).DEEPSEEK_API_KEY;

    const plan = await step.do("plan", () => runPlan(db, runId));
    if (!plan || plan.status !== "running") {
      return { skipped: true };
    }
    if (!apiKey) {
      await step.do("no-key", () =>
        finishRun(
          db,
          runId,
          "errored",
          new Date(),
          "DEEPSEEK_API_KEY is not set"
        )
      );
      return { skipped: true };
    }
    const chat = deepseekChat({
      ...DEFAULT_MODEL,
      apiKey,
      model: this.env.AI_MODEL || DEFAULT_MODEL.model,
      reasoning: reasoningOf(this.env.AI_REASONING),
    });

    const batches = chunks(plan.wordIds, BATCH_WORDS);
    try {
      for (let start = 0; start < batches.length; start += PARALLEL) {
        // oxlint-disable-next-line no-await-in-loop -- steps run a few at a time, in order
        const status = await step.do(`status-${start}`, () =>
          runStatus(db, runId)
        );
        if (status !== "running") {
          return { stopped: status };
        }
        // oxlint-disable-next-line no-await-in-loop -- see above
        await Promise.all(
          batches
            .slice(start, start + PARALLEL)
            .map(async (wordIds, offset) => {
              const name = `batch-${start + offset}`;
              try {
                await step.do(
                  name,
                  {
                    retries: {
                      backoff: "exponential",
                      delay: "20 seconds",
                      limit: 3,
                    },
                    timeout: "6 minutes",
                  },
                  async () => {
                    const result = await enrichBatch(db, chat, runId, wordIds);
                    // Nothing usable came back (truncated or garbled JSON): retry.
                    if (result.applied === 0 && result.failed > 0) {
                      throw new Error("the model's answer had no usable words");
                    }
                    return { applied: result.applied, failed: result.failed };
                  }
                );
              } catch {
                // Out of retries: count the batch as failed and keep going.
                await step.do(`${name}-failed`, () =>
                  recordFailed(db, runId, wordIds.length)
                );
              }
            })
        );
      }
    } catch (error) {
      await step.do("errored", () =>
        finishRun(db, runId, "errored", new Date(), errorText(error))
      );
      throw error;
    }
    await step.do("finish", () => finishRun(db, runId, "complete", new Date()));
    return { complete: true };
  }
}
