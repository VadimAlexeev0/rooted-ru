import {
  CARD_PROMPTS,
  CARD_SOURCES,
  WORD_PAUSE_REASONS,
} from "@rooted-ru/db/schema/study";
import { z } from "zod";

import { hasExtras } from "../billing/entitlement";
import { protectedProcedure } from "../index";
import { answerCard, undoAnswer } from "../study/answer";
import { listPaused } from "../study/library";
import { offlinePack } from "../study/pack";
import { pauseWord, unpauseWord } from "../study/pause";
import { getSession, startSession } from "../study/session";
import { syncRounds } from "../study/sync";
import { isTimeZone } from "../study/time";
import { queueWord, today, unqueueWord } from "../study/today";
import { wordProgress } from "../study/word";

// The study API (M3). Every procedure acts on the signed-in learner only.
// `now` is read once per call and passed down, like the engine expects.

const timeZone = z
  .string()
  .max(64)
  .refine(isTimeZone, { message: "unknown time zone" });
const sessionId = z.uuid();
const seq = z.number().int().min(1);

const answer = z.discriminatedUnion("prompt", [
  z.object({ choice: z.enum(["learn", "know"]), prompt: z.literal("intro") }),
  z.object({
    choice: z.number().int().min(0).max(9),
    prompt: z.literal("check"),
  }),
  z.object({ prompt: z.literal("recall"), remembered: z.boolean() }),
  z.object({ prompt: z.literal("type"), typed: z.string().max(80) }),
  z.object({
    choice: z.number().int().min(0).max(9),
    prompt: z.literal("listen"),
  }),
]);

const offlineRound = z.object({
  answers: z
    .array(
      z.object({
        answer,
        answeredAt: z.coerce.date(),
        durationMs: z.number().int().min(0).max(3_600_000).optional(),
        seq,
      })
    )
    .max(200),
  cards: z
    .array(
      z.object({
        addedBy: seq.nullish(),
        claimedKnown: z.boolean().optional(),
        options: z.array(z.number().int().min(1)).max(9).nullish(),
        planned: z.boolean().optional(),
        prompt: z.enum(CARD_PROMPTS),
        seq: seq.max(500),
        sortKey: z.number().finite(),
        source: z.enum(CARD_SOURCES),
        wordId: z.number().int().min(1),
      })
    )
    .min(1)
    .max(200),
  sessionId,
  startedAt: z.coerce.date(),
  timeZone,
});

export const studyRouter = {
  /** Records one answer. Safe to retry with the same (session, seq, attempt). */
  answer: protectedProcedure
    .input(
      z.object({
        answer,
        answeredAt: z.coerce.date().optional(),
        attempt: z.number().int().min(0).max(1).default(0),
        durationMs: z.number().int().min(0).max(3_600_000).optional(),
        seq,
        sessionId,
      })
    )
    .handler(({ context, input }) =>
      answerCard(context.db, context.session.user.id, input, new Date())
    ),
  /**
   * The offline pack: a week of due words, new words, cards and options,
   * for building and grading rounds without a connection. Free.
   */
  pack: protectedProcedure.handler(async ({ context }) => {
    const userId = context.session.user.id;
    const now = new Date();
    return offlinePack(
      context.db,
      userId,
      now,
      await hasExtras(context, userId, now)
    );
  }),
  /**
   * Takes a word out of rounds: paused, already known, or skipped for
   * today. From a round, its remaining cards for the word go too.
   */
  pause: protectedProcedure
    .input(
      z.object({
        reason: z.enum(WORD_PAUSE_REASONS),
        sessionId: sessionId.optional(),
        wordId: z.number().int().min(1),
      })
    )
    .handler(({ context, input }) =>
      pauseWord(context.db, context.session.user.id, input, new Date())
    ),
  /** Words taken out of rounds (paused, known, or skipped today). */
  paused: protectedProcedure.handler(({ context }) =>
    listPaused(context.db, context.session.user.id, new Date())
  ),
  /** "Study this word": queue a word to come first among new words. */
  queue: protectedProcedure
    .input(z.object({ wordId: z.number().int().min(1) }))
    .handler(({ context, input }) =>
      queueWord(context.db, context.session.user.id, input.wordId)
    ),
  /** A session by id, to resume it. */
  session: protectedProcedure
    .input(z.object({ sessionId }))
    .handler(({ context, input }) =>
      getSession(
        context.db,
        context.session.user.id,
        input.sessionId,
        new Date()
      )
    ),
  /**
   * Starts today's session with a client-generated id, or returns the session
   * already running.
   */
  start: protectedProcedure
    .input(z.object({ sessionId, timeZone }))
    .handler(async ({ context, input }) => {
      const userId = context.session.user.id;
      const now = new Date();
      return startSession(
        context.db,
        userId,
        input,
        now,
        await hasExtras(context, userId, now)
      );
    }),
  /**
   * Rounds studied offline, replayed at the times they were answered. Safe
   * to retry. Needs no Premium: what was studied counts.
   */
  sync: protectedProcedure
    .input(
      z.object({
        deviceNow: z.coerce.date().optional(),
        rounds: z.array(offlineRound).min(1).max(20),
      })
    )
    .handler(({ context, input }) =>
      syncRounds(context.db, context.session.user.id, input, new Date())
    ),
  /** The Today screen: running session or next mix, goal, streak, recall. */
  today: protectedProcedure
    .input(z.object({ timeZone }))
    .handler(async ({ context, input }) => {
      const userId = context.session.user.id;
      const now = new Date();
      return today(
        context.db,
        userId,
        input.timeZone,
        now,
        await hasExtras(context, userId, now)
      );
    }),
  /** Undoes the session's latest answer, once. */
  undo: protectedProcedure
    .input(z.object({ seq, sessionId }))
    .handler(({ context, input }) =>
      undoAnswer(context.db, context.session.user.id, input, new Date())
    ),
  /** Brings a paused word back into rounds, its memory state unchanged. */
  unpause: protectedProcedure
    .input(z.object({ wordId: z.number().int().min(1) }))
    .handler(({ context, input }) =>
      unpauseWord(context.db, context.session.user.id, input.wordId)
    ),
  unqueue: protectedProcedure
    .input(z.object({ wordId: z.number().int().min(1) }))
    .handler(({ context, input }) =>
      unqueueWord(context.db, context.session.user.id, input.wordId)
    ),
  /** The learner's stage for one word, for word detail. */
  word: protectedProcedure
    .input(z.object({ wordId: z.number().int().min(1) }))
    .handler(({ context, input }) =>
      wordProgress(
        context.db,
        context.session.user.id,
        input.wordId,
        new Date()
      )
    ),
};
