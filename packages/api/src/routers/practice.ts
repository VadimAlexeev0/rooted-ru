import { z } from "zod";

import {
  entitledReadProcedure,
  protectedProcedure,
  readProcedure,
} from "../index";
import { PRACTICE_MODES, practiceModes, practiceRound } from "../practice";
import { logAlphabet, logPractice } from "../study/practice";

/** Results per logged round: the longest is three Match boards of five. */
const MAX_RESULTS = 60;

// Practice (M11). Logged to practice_log only; never moves the schedule.

export const practiceRouter = {
  /** A finished alphabet drill: one result per question, no words. */
  alphabet: protectedProcedure
    .input(
      z.object({
        results: z
          .array(
            z.object({
              correct: z.boolean(),
              durationMs: z.number().int().min(0).max(600_000).optional(),
            })
          )
          .min(1)
          .max(20),
      })
    )
    .handler(({ context, input }) =>
      logAlphabet(context.db, context.session.user.id, input.results)
    ),
  /** A finished round's results, one row per word. */
  log: protectedProcedure
    .input(
      z.object({
        mode: z.enum(PRACTICE_MODES),
        results: z
          .array(
            z.object({
              correct: z.boolean(),
              durationMs: z.number().int().min(0).max(600_000).optional(),
              wordId: z.number().int().min(1),
            })
          )
          .min(1)
          .max(MAX_RESULTS),
      })
    )
    .handler(({ context, input }) =>
      logPractice(
        context.db,
        context.session.user.id,
        input.mode,
        input.results
      )
    ),
  /** Each mode, and whether the learner has studied enough for it. */
  modes: readProcedure.handler(({ context }) =>
    practiceModes(context.db, context.session.user.id)
  ),
  /** One round of a mode; empty when there isn't enough material. */
  round: entitledReadProcedure
    .input(z.object({ mode: z.enum(PRACTICE_MODES) }))
    .handler(({ context, input }) =>
      practiceRound(context.db, context.session.user.id, input.mode)
    ),
};
