import { ORPCError } from "@orpc/server";
import { ASPECTS, GENDERS, PARTS_OF_SPEECH } from "@rooted-ru/content";
import { WORD_FLAG_KINDS, WORD_FLAG_STATUSES } from "@rooted-ru/db/schema/ai";
import { REVIEW_STATES } from "@rooted-ru/db/schema/content";
import { REPORT_STATUSES } from "@rooted-ru/db/schema/study";
import { z } from "zod";

import { buildAiCollections } from "../admin/ai-collections";
import {
  createCollection,
  getAdminCollection,
  listAdminCollections,
  reorderCollections,
  setCollectionWords,
  updateCollection,
} from "../admin/collections";
import {
  REVIEW_TARGETS,
  getAdminWord,
  listSentences,
  listWords,
  setReview,
  setRootLinkReview,
  setSenses,
  updateSentence,
  updateWord,
} from "../admin/content";
import { acceptDraft, dismissDraft, listDrafts } from "../admin/drafts";
import { getLearner, listLearners } from "../admin/learners";
import { adminOverview } from "../admin/overview";
import { listReports, resolveReport } from "../admin/reports";
import { listRootLinks, setRootReview } from "../admin/roots";
import { estimateAudio, undoAudioRun } from "../ai/audio";
import {
  MAX_RUN_WORDS,
  createRun,
  estimateRun,
  runBatchId,
  finishRun,
  insertRun,
  getRun,
  listRuns,
  replayRun,
  runInstanceId,
  setRunInstance,
  undoRun,
  undoWord,
} from "../ai/enrich";
import { listFlags, resolveFlag } from "../ai/flags";
import { ttsLabel } from "../ai/tts";
import {
  endEntitlement,
  premiumStatus,
  setEntitlement,
} from "../billing/entitlement";
import { adminProcedure } from "../index";

// Admin (plan §4, M8). Every procedure is an adminProcedure: the server
// checks the role on each call.

const id = z.number().int().min(1);
const review = z.enum(REVIEW_STATES);
const page = {
  page: z.number().int().min(0).default(0),
  pageSize: z.number().int().min(1).max(100).default(50),
};
const slug = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
const collectionFields = {
  description: z.string().max(500).nullable().optional(),
  kind: z.enum(["theme", "situation"]),
  slug,
  starter: z.boolean(),
  title: z.string().trim().min(1).max(100),
};

const scope = z
  .object({
    fromRank: z.number().int().min(1).default(1),
    onlyNew: z.boolean().default(true),
    toRank: z.number().int().min(1).max(100_000),
  })
  .refine((value) => value.toRank >= value.fromRank, {
    message: "The range ends before it starts.",
  });

export const adminRouter = {
  ai: {
    audio: {
      /** Clips, minutes of speech and likely cost of an audio run. Shown before every run. */
      estimate: adminProcedure
        .input(scope)
        .handler(async ({ context, input }) => {
          const voice = context.audio?.voice ?? null;
          if (!voice) {
            return { configured: false as const };
          }
          const estimate = await estimateAudio(context.db, input, voice);
          return {
            capped: estimate.words >= MAX_RUN_WORDS,
            clips: estimate.clips,
            configured: true as const,
            estimateUsd: estimate.estimateUsd,
            minutes: estimate.minutes,
            usage: estimate.usage,
            voice: ttsLabel(voice),
            words: estimate.words,
          };
        }),
      /** Starts an audio run as a Workflow. Off until the stage sets TTS_PROVIDER. */
      start: adminProcedure.input(scope).handler(async ({ context, input }) => {
        const pipeline = context.audio;
        if (!pipeline?.voice) {
          throw new ORPCError("PRECONDITION_FAILED", {
            message: "This stage has no voice set up (TTS_PROVIDER).",
          });
        }
        const estimate = await estimateAudio(context.db, input, pipeline.voice);
        const run = await insertRun(context.db, {
          estimateUsd: estimate.estimateUsd,
          kind: "audio",
          model: ttsLabel(pipeline.voice),
          scope: input,
          startedBy: context.session.user.id,
          wordIds: estimate.wordIds,
        });
        try {
          const instanceId = await pipeline.start(run.id);
          await setRunInstance(context.db, run.id, instanceId);
        } catch (error) {
          await finishRun(
            context.db,
            run.id,
            "errored",
            new Date(),
            error instanceof Error ? error.message : String(error)
          );
          throw error;
        }
        return getRun(context.db, run.id);
      }),
    },
    /** Words a run would cover and what it would likely cost. Shown before every run. */
    estimate: adminProcedure
      .input(scope)
      .handler(async ({ context, input }) => {
        const estimate = await estimateRun(
          context.db,
          input,
          context.ai?.model
        );
        return {
          basis: estimate.basis,
          capped: estimate.words >= MAX_RUN_WORDS,
          configured: Boolean(context.ai),
          estimateUsd: estimate.estimateUsd,
          model: context.ai?.model ?? null,
          usage: estimate.usage,
          words: estimate.words,
        };
      }),
    flags: {
      list: adminProcedure
        .input(
          z.object({
            ...page,
            kind: z.enum(WORD_FLAG_KINDS).optional(),
            status: z.enum(WORD_FLAG_STATUSES).default("open"),
          })
        )
        .handler(({ context, input }) => listFlags(context.db, input)),
      resolve: adminProcedure
        .input(z.object({ id, status: z.enum(WORD_FLAG_STATUSES) }))
        .handler(({ context, input }) =>
          resolveFlag(context.db, input.id, input.status, new Date())
        ),
    },
    runs: {
      cancel: adminProcedure
        .input(z.object({ id }))
        .handler(async ({ context, input }) => {
          const run = await getRun(context.db, input.id);
          const instanceId = await runInstanceId(context.db, input.id);
          const pipeline = run.kind === "audio" ? context.audio : context.ai;
          if (run.status === "running" && instanceId && pipeline) {
            await pipeline.stop(instanceId);
          }
          const batchId = await runBatchId(context.db, input.id);
          if (batchId && context.ai) {
            await context.ai.cancelBatch(batchId);
          }
          await finishRun(context.db, input.id, "cancelled", new Date());
          return getRun(context.db, input.id);
        }),
      get: adminProcedure
        .input(z.object({ id }))
        .handler(({ context, input }) => getRun(context.db, input.id)),
      list: adminProcedure
        .input(z.object(page))
        .handler(({ context, input }) => listRuns(context.db, input)),
      /**
       * Applies a finished run's stored model responses again, without
       * asking the model: the way back if parsing or applying had a bug.
       */
      replay: adminProcedure
        .input(z.object({ id }))
        .handler(async ({ context, input }) => {
          const run = await getRun(context.db, input.id);
          if (run.kind !== "enrich" || run.status === "running") {
            throw new ORPCError("PRECONDITION_FAILED", {
              message: "Only a finished enrichment run can be replayed.",
            });
          }
          return replayRun(context.db, input.id);
        }),
      /** Starts an enrichment run as a Workflow. */
      start: adminProcedure.input(scope).handler(async ({ context, input }) => {
        const { ai } = context;
        if (!ai) {
          throw new ORPCError("PRECONDITION_FAILED", {
            message:
              "This stage has no key for its AI model (ANTHROPIC_API_KEY or DEEPSEEK_API_KEY).",
          });
        }
        const run = await createRun(context.db, {
          model: ai.model,
          scope: input,
          startedBy: context.session.user.id,
        });
        try {
          const instanceId = await ai.startEnrich(run.id);
          await setRunInstance(context.db, run.id, instanceId);
        } catch (error) {
          await finishRun(
            context.db,
            run.id,
            "errored",
            new Date(),
            error instanceof Error ? error.message : String(error)
          );
          throw error;
        }
        return getRun(context.db, run.id);
      }),
      /** Undoes every change the run made. */
      undo: adminProcedure
        .input(z.object({ id }))
        .handler(async ({ context, input }) => {
          const run = await getRun(context.db, input.id);
          if (run.status === "running") {
            throw new ORPCError("CONFLICT", {
              message: "Cancel the run before undoing it.",
            });
          }
          if (run.kind === "audio") {
            if (!context.audio) {
              throw new ORPCError("PRECONDITION_FAILED", {
                message: "This stage has no audio bucket.",
              });
            }
            await undoAudioRun(
              context.db,
              context.audio.store,
              input.id,
              new Date()
            );
          } else {
            await undoRun(context.db, input.id, new Date());
          }
          return getRun(context.db, input.id);
        }),
    },
    /** Undoes one word's live AI output. */
    undoWord: adminProcedure
      .input(z.object({ wordId: id }))
      .handler(({ context, input }) =>
        undoWord(context.db, input.wordId, new Date())
      ),
  },
  collections: {
    /**
     * Builds Explore sets from the AI's themes and situations. New sets wait
     * for review; sets an editor changed since the last build are kept.
     */
    buildFromAi: adminProcedure.handler(({ context }) =>
      buildAiCollections(context.db, new Date())
    ),
    create: adminProcedure
      .input(
        z.object({
          ...collectionFields,
          starter: collectionFields.starter.default(false),
        })
      )
      .handler(({ context, input }) =>
        createCollection(context.db, input, new Date())
      ),
    get: adminProcedure
      .input(z.object({ id }))
      .handler(({ context, input }) =>
        getAdminCollection(context.db, input.id)
      ),
    list: adminProcedure.handler(({ context }) =>
      listAdminCollections(context.db)
    ),
    /** Explore order: the listed sets first, in this order. */
    reorder: adminProcedure
      .input(z.object({ ids: z.array(id).min(1).max(200) }))
      .handler(({ context, input }) =>
        reorderCollections(context.db, input.ids, new Date())
      ),
    setWords: adminProcedure
      .input(z.object({ id, wordIds: z.array(id).max(500) }))
      .handler(({ context, input }) =>
        setCollectionWords(context.db, input.id, input.wordIds, new Date())
      ),
    update: adminProcedure
      .input(
        z.object({
          id,
          patch: z.object(collectionFields).partial(),
        })
      )
      .handler(({ context, input }) =>
        updateCollection(context.db, input.id, input.patch, new Date())
      ),
  },
  /** AI-drafted example sentences waiting for an editor (plan M9). */
  drafts: {
    accept: adminProcedure
      .input(
        z.object({
          en: z.string().trim().min(1).max(1000),
          ru: z.string().trim().min(1).max(1000),
          wordId: id,
        })
      )
      .handler(({ context, input }) =>
        acceptDraft(
          context.db,
          input.wordId,
          { en: input.en, ru: input.ru },
          new Date()
        )
      ),
    dismiss: adminProcedure
      .input(z.object({ wordId: id }))
      .handler(({ context, input }) =>
        dismissDraft(context.db, input.wordId, new Date())
      ),
    list: adminProcedure
      .input(z.object(page))
      .handler(({ context, input }) => listDrafts(context.db, input)),
  },
  learners: {
    get: adminProcedure
      .input(z.object({ userId: z.string().min(1).max(100) }))
      .handler(({ context, input }) =>
        getLearner(context.db, input.userId, new Date())
      ),
    /** Grants Premium by hand (support, testers), open-ended or until a date. */
    grantPremium: adminProcedure
      .input(
        z.object({
          expiresAt: z.coerce.date().nullable().default(null),
          userId: z.string().min(1).max(100),
        })
      )
      .handler(async ({ context, input }) => {
        const now = new Date();
        if (input.expiresAt && input.expiresAt <= now) {
          throw new ORPCError("BAD_REQUEST", {
            message: "The end date has to be in the future.",
          });
        }
        await getLearner(context.db, input.userId, now);
        await setEntitlement(
          context.db,
          {
            expiresAt: input.expiresAt,
            source: "admin",
            status: "active",
            userId: input.userId,
          },
          now
        );
        return premiumStatus(context.db, input.userId, now);
      }),
    list: adminProcedure
      .input(z.object({ ...page, query: z.string().max(100).optional() }))
      .handler(({ context, input }) => listLearners(context.db, input)),
    /** Ends an admin grant. Store subscriptions end through the store. */
    revokePremium: adminProcedure
      .input(z.object({ userId: z.string().min(1).max(100) }))
      .handler(async ({ context, input }) => {
        const now = new Date();
        await endEntitlement(context.db, input.userId, "admin", now);
        return premiumStatus(context.db, input.userId, now);
      }),
  },
  overview: adminProcedure.handler(({ context }) =>
    adminOverview(context.db, new Date())
  ),
  reports: {
    list: adminProcedure
      .input(
        z.object({ ...page, status: z.enum(REPORT_STATUSES).default("open") })
      )
      .handler(({ context, input }) => listReports(context.db, input)),
    resolve: adminProcedure
      .input(z.object({ id, status: z.enum(REPORT_STATUSES) }))
      .handler(({ context, input }) =>
        resolveReport(context.db, input.id, input.status, new Date())
      ),
  },
  /** Approve or reject rows in bulk. */
  review: adminProcedure
    .input(
      z.object({
        ids: z.array(id).min(1).max(500),
        review,
        target: z.enum(REVIEW_TARGETS),
      })
    )
    .handler(({ context, input }) =>
      setReview(context.db, input.target, input.ids, input.review)
    ),
  rootLinks: {
    list: adminProcedure
      .input(z.object({ ...page, review: review.default("pending") }))
      .handler(({ context, input }) => listRootLinks(context.db, input)),
    review: adminProcedure
      .input(z.object({ review, rootId: id, wordId: id }))
      .handler(({ context, input }) =>
        setRootLinkReview(context.db, input.wordId, input.rootId, input.review)
      ),
    /** Every link of one root still in `from`, at once. */
    reviewRoot: adminProcedure
      .input(z.object({ from: review, review, rootId: id }))
      .handler(async ({ context, input }) => ({
        changed: await setRootReview(
          context.db,
          input.rootId,
          input.review,
          input.from
        ),
      })),
  },
  sentences: {
    list: adminProcedure
      .input(z.object({ ...page, review: review.optional() }))
      .handler(({ context, input }) => listSentences(context.db, input)),
    update: adminProcedure
      .input(
        z.object({
          en: z.string().trim().min(1).max(1000).optional(),
          id,
          ru: z.string().trim().min(1).max(1000).optional(),
        })
      )
      .handler(({ context, input }) =>
        updateSentence(
          context.db,
          input.id,
          { en: input.en, ru: input.ru },
          new Date()
        )
      ),
  },
  words: {
    get: adminProcedure
      .input(z.object({ id }))
      .handler(({ context, input }) => getAdminWord(context.db, input.id)),
    list: adminProcedure
      .input(
        z.object({
          ...page,
          held: z.boolean().optional(),
          pos: z.enum(PARTS_OF_SPEECH).optional(),
          query: z.string().max(100).optional(),
          review: review.optional(),
        })
      )
      .handler(({ context, input }) => listWords(context.db, input)),
    /** Replace the senses with this list, in order. */
    setSenses: adminProcedure
      .input(
        z.object({
          senses: z
            .array(
              z.object({
                gloss: z.string().trim().min(1).max(300),
                id: id.optional(),
                labels: z.array(z.string().trim().min(1).max(50)).max(10),
              })
            )
            .min(1)
            .max(30),
          wordId: id,
        })
      )
      .handler(({ context, input }) =>
        setSenses(context.db, input.wordId, input.senses, new Date())
      ),
    update: adminProcedure
      .input(
        z.object({
          id,
          patch: z
            .object({
              animate: z.boolean().nullable(),
              aspect: z.enum(ASPECTS).nullable(),
              gender: z.enum(GENDERS).nullable(),
              heldReason: z.string().max(100).nullable(),
              ipa: z.string().max(100).nullable(),
              lemma: z.string().trim().min(1).max(100),
              pos: z.enum(PARTS_OF_SPEECH),
              translit: z.string().trim().min(1).max(100),
            })
            .partial(),
        })
      )
      .handler(({ context, input }) =>
        updateWord(context.db, input.id, input.patch, new Date())
      ),
  },
};
