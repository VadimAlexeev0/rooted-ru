import { AUDIO_BATCH_WORDS, audioBatch } from "@rooted-ru/api/ai/audio";
import {
  finishRun,
  recordFailed,
  runPlan,
  runStatus,
} from "@rooted-ru/api/ai/enrich";
import { ttsSpeak } from "@rooted-ru/api/ai/tts";
import { chunks } from "@rooted-ru/api/study/plan";
import { createDb } from "@rooted-ru/db";
import { WorkflowEntrypoint } from "cloudflare:workers";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";

import { audioStore, voiceConfig } from "./voice";

// The audio run (plan M9, §8): records each word's headword and card
// sentence with the stage's voice. One durable step per batch, two at a
// time (TTS providers rate-limit harder than text models); a cancel from
// /admin is seen at the next batch.

export interface AudioParams {
  runId: number;
}

const PARALLEL = 2;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export class AudioWorkflow extends WorkflowEntrypoint<Env, AudioParams> {
  async run(event: Readonly<WorkflowEvent<AudioParams>>, step: WorkflowStep) {
    const { runId } = event.payload;
    const db = createDb(this.env);
    const config = voiceConfig(this.env);

    const plan = await step.do("plan", () => runPlan(db, runId));
    if (!plan || plan.status !== "running") {
      return { skipped: true };
    }
    if (!config) {
      await step.do("no-voice", () =>
        finishRun(
          db,
          runId,
          "errored",
          new Date(),
          "TTS_PROVIDER or its key is not set"
        )
      );
      return { skipped: true };
    }
    const { apiKey: _apiKey, ...voice } = config;
    const speak = ttsSpeak(config);
    const store = audioStore(this.env.AUDIO_BUCKET);

    const batches = chunks(plan.wordIds, AUDIO_BATCH_WORDS);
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
                      delay: "30 seconds",
                      limit: 3,
                    },
                    timeout: "5 minutes",
                  },
                  async () => {
                    const result = await audioBatch(
                      db,
                      store,
                      speak,
                      voice,
                      runId,
                      wordIds
                    );
                    return { clips: result.clips };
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
