import {
  BATCH_API_REQUESTS,
  BATCH_WORDS,
  collectBatch,
  enrichBatch,
  finishRun,
  recordFailed,
  runPlan,
  runStatus,
  submitBatch,
  usesBatchApi,
} from "@rooted-ru/api/ai/enrich";
import type { Batches, Chat } from "@rooted-ru/api/ai/model";
import { chunks } from "@rooted-ru/api/study/plan";
import { createDb } from "@rooted-ru/db";
import type { Database } from "@rooted-ru/db";
import { WorkflowEntrypoint } from "cloudflare:workers";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";

import { textModel } from "./text-model";

// The enrichment run (plan M9, §8): one Workflow instance per run, started
// from /admin, so a run survives deploys and restarts and resumes where it
// stopped. Small runs ask the model directly, a few word batches at a time.
// Large runs on Claude go through its Message Batches API at half price:
// slices of requests are sent one after another, with the run's status
// checked between slices and on every poll, so cancelling stops it.

export interface EnrichParams {
  runId: number;
}

/** Requests in flight at once when asking directly. */
const PARALLEL = 8;
/** Polls per message batch before giving up (the API's limit is 24 hours). */
const MAX_POLLS = 160;

/** 1, 2, 4 and 8 minutes, then every 10 minutes. */
const pollDelay = (poll: number) => Math.min(60_000 * 2 ** poll, 600_000);

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

type Status = Awaited<ReturnType<typeof runStatus>>;

/** One word batch asked directly, as its own retried step. */
async function wordBatch(context: RunContext, wordIds: number[], name: string) {
  const { chat, db, runId, step } = context;
  try {
    await step.do(
      name,
      {
        retries: { backoff: "exponential", delay: "20 seconds", limit: 3 },
        timeout: "6 minutes",
      },
      async () => {
        const result = await enrichBatch(db, chat, runId, wordIds);
        // Nothing usable came back (truncated or garbled JSON): retry.
        if (result.applied === 0 && result.refused === 0 && result.failed > 0) {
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
}

/** Asks the model directly, a few word batches at a time. */
async function direct(context: RunContext): Promise<Status | null> {
  const { db, runId, step, wordBatches } = context;
  for (let start = 0; start < wordBatches.length; start += PARALLEL) {
    // oxlint-disable-next-line no-await-in-loop -- steps run a few at a time, in order
    const status = await step.do(`status-${start}`, () => runStatus(db, runId));
    if (status !== "running") {
      return status;
    }
    // oxlint-disable-next-line no-await-in-loop -- see above
    await Promise.all(
      wordBatches
        .slice(start, start + PARALLEL)
        .map((wordIds, offset) =>
          wordBatch(context, wordIds, `batch-${start + offset}`)
        )
    );
  }
  return null;
}

/** Sends the run as message batches, one slice at a time. */
async function viaBatchApi(
  context: RunContext,
  batches: Batches
): Promise<Status | null> {
  const { chat, db, runId, step, wordBatches } = context;
  for (let first = 0; first < wordBatches.length; first += BATCH_API_REQUESTS) {
    const slice = wordBatches.slice(first, first + BATCH_API_REQUESTS);
    // oxlint-disable-next-line no-await-in-loop -- slices run one after another, so a cancelled run stops between them
    const status = await step.do(`status-${first}`, () => runStatus(db, runId));
    if (status !== "running") {
      return status;
    }
    // oxlint-disable-next-line no-await-in-loop -- see above
    const batchId = await step.do(`submit-${first}`, () =>
      submitBatch(db, batches, runId, slice, first)
    );
    for (let poll = 0; ; poll += 1) {
      // oxlint-disable-next-line no-await-in-loop -- polling waits on purpose
      await step.sleep(`wait-${first}-${poll}`, pollDelay(poll));
      // oxlint-disable-next-line no-await-in-loop -- see above
      const state = await step.do(`poll-${first}-${poll}`, async () => {
        const current = await runStatus(db, runId);
        if (current !== "running") {
          await batches.cancel(batchId);
          return current ?? "cancelled";
        }
        return (await batches.ended(batchId)) ? "ended" : "waiting";
      });
      if (state === "ended") {
        break;
      }
      if (state !== "waiting") {
        return state;
      }
      if (poll >= MAX_POLLS) {
        throw new Error(`message batch ${batchId} did not finish`);
      }
    }
    // oxlint-disable-next-line no-await-in-loop -- see above
    const retry = await step.do(`collect-${first}`, () =>
      collectBatch(db, batches, chat, runId, batchId, slice, first)
    );
    for (const index of retry) {
      const wordIds = wordBatches[index];
      if (wordIds) {
        // oxlint-disable-next-line no-await-in-loop -- retried one at a time
        await wordBatch(context, wordIds, `retry-${index}`);
      }
    }
  }
  return null;
}

interface RunContext {
  chat: Chat;
  db: Database;
  runId: number;
  step: WorkflowStep;
  wordBatches: number[][];
}

export class EnrichWorkflow extends WorkflowEntrypoint<Env, EnrichParams> {
  async run(event: Readonly<WorkflowEvent<EnrichParams>>, step: WorkflowStep) {
    const { runId } = event.payload;
    const db = createDb(this.env);
    const text = textModel(this.env);

    const plan = await step.do("plan", () => runPlan(db, runId));
    if (!plan || plan.status !== "running") {
      return { skipped: true };
    }
    const { chat } = text;
    if (!chat) {
      await step.do("no-key", () =>
        finishRun(
          db,
          runId,
          "errored",
          new Date(),
          `${text.keyName} is not set`
        )
      );
      return { skipped: true };
    }

    const wordBatches = chunks(plan.wordIds, BATCH_WORDS);
    const context = { chat, db, runId, step, wordBatches };
    try {
      const stopped =
        text.batches && usesBatchApi(text.model, plan.wordIds.length)
          ? await viaBatchApi(context, text.batches)
          : await direct(context);
      if (stopped) {
        return { stopped };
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
