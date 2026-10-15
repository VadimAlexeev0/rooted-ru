import { z } from "zod";

import { protectedProcedure } from "../index";
import {
  logPractice,
  MATCH_SIZE,
  matchRound,
  PRACTICE_MODES,
} from "../study/practice";

// Practice (M11). Logged to practice_log only; never moves the schedule.

export const practiceRouter = {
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
          .max(MATCH_SIZE * 4),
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
  /** Words for one Match round; empty until enough words are studied. */
  match: protectedProcedure.handler(({ context }) =>
    matchRound(context.db, context.session.user.id)
  ),
};
