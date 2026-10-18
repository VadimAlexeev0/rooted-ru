import { MOTIVATIONS } from "@rooted-ru/content";
import { z } from "zod";

import { deleteAccount, exportLearnerData } from "../account";
import { requirePremium } from "../billing/entitlement";
import { protectedProcedure } from "../index";
import {
  getProfile,
  onboard,
  resetLevel,
  skipOnboarding,
  updateSettings,
} from "../study/profile";
import { progress, stageWords } from "../study/progress";
import { isTimeZone, localDate } from "../study/time";

// Onboarding, settings, progress and account deletion (M6). Every procedure
// acts on the signed-in learner only.

const timeZone = z
  .string()
  .max(64)
  .refine(isTimeZone, { message: "unknown time zone" });
const cyrillic = z.enum(["yes", "little", "no"]);
const startingPoint = z.enum(["none", "basics", "conversational"]);
const dailyGoal = z.number().int().min(1).max(3);
const sessionLength = z.enum(["short", "standard", "long"]);
const targetRecall = z.number().min(0.8).max(0.95);
const motivation = z.enum(MOTIVATIONS);
const commitDays = z.number().int().min(3).max(30);
const reminderHour = z.number().int().min(0).max(23);

export const profileRouter = {
  /** "Delete account": type DELETE to confirm; learning data goes too. */
  deleteAccount: protectedProcedure
    .input(z.object({ confirm: z.literal("DELETE") }))
    .handler(({ context }) =>
      deleteAccount(
        context.db,
        context.session.user.id,
        context.billing,
        context.analytics
      )
    ),
  /** "Download my data": everything kept about the learner, as JSON. */
  exportData: protectedProcedure.handler(({ context }) =>
    exportLearnerData(context.db, context.session.user.id)
  ),
  get: protectedProcedure.handler(({ context }) =>
    getProfile(context.db, context.session.user.id)
  ),
  onboard: protectedProcedure
    .input(
      z.object({
        commitDays: commitDays.optional(),
        cyrillic,
        dailyGoal,
        emailReminders: z.boolean().optional(),
        motivation: motivation.optional(),
        reminderHour: reminderHour.optional(),
        startingPoint,
        timeZone,
      })
    )
    .handler(({ context, input }) => {
      const now = new Date();
      return onboard(
        context.db,
        context.session.user.id,
        input,
        now,
        localDate(now, input.timeZone)
      );
    }),
  resetLevel: protectedProcedure.handler(({ context }) =>
    resetLevel(context.db, context.session.user.id)
  ),
  skipOnboarding: protectedProcedure
    .input(z.object({ timeZone }))
    .handler(({ context, input }) =>
      skipOnboarding(
        context.db,
        context.session.user.id,
        input.timeZone,
        new Date()
      )
    ),
  update: protectedProcedure
    .input(
      z
        .object({
          autoplay: z.boolean(),
          cyrillic,
          dailyGoal,
          emailReminders: z.boolean(),
          fsrsTuned: z.boolean(),
          listenCards: z.boolean(),
          reminderHour,
          sessionLength,
          targetRecall,
          timeZone,
          typeAnswers: z.boolean(),
        })
        .partial()
    )
    .handler(async ({ context, input }) => {
      const userId = context.session.user.id;
      if (input.typeAnswers || input.listenCards) {
        await requirePremium(context, userId, new Date());
      }
      return updateSettings(context.db, userId, input);
    }),
};

export const progressRouter = {
  get: protectedProcedure
    .input(z.object({ timeZone }))
    .handler(({ context, input }) =>
      progress(context.db, context.session.user.id, input.timeZone, new Date())
    ),
  stage: protectedProcedure
    .input(
      z.object({
        page: z.number().int().min(0).default(0),
        pageSize: z.number().int().min(1).max(100).default(50),
        stage: z.enum(["learning", "growing", "solid", "rooted"]),
      })
    )
    .handler(({ context, input }) =>
      stageWords(context.db, context.session.user.id, input.stage, input)
    ),
};
