import { getProfile, updateSettings } from "@rooted-ru/api/study/profile";
import { startSession } from "@rooted-ru/api/study/session";
import { learnersToTune, tuneLearner } from "@rooted-ru/api/study/tune";
import { createDb } from "@rooted-ru/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { runCron } from "../src/cron";
import { instantAt } from "./lifecycle/clock";
import { newLearnerId } from "./lifecycle/learner";
import { seedVocabulary } from "./lifecycle/run";

// The weekly fit's plumbing. Whether a fit helps is the struggling
// learner's lifecycle test (pnpm test:lifecycle).

const ZONE = "Europe/London";
const db = () => createDb(env);

async function newLearner() {
  await seedVocabulary();
  const userId = await newLearnerId("tune");
  await startSession(
    db(),
    userId,
    { sessionId: crypto.randomUUID(), timeZone: ZONE },
    instantAt("2027-05-03", 9 * 60, ZONE),
    false
  );
  return userId;
}

describe("FSRS tuning", () => {
  it("leaves a learner with few reviews on the defaults", async () => {
    const userId = await newLearner();
    const now = instantAt("2027-05-10", 3 * 60, "UTC");
    expect(await learnersToTune(db(), now, 50)).not.toContain(userId);
    expect(await tuneLearner(db(), userId, now)).toBeNull();
    const profile = await getProfile(db(), userId);
    expect(profile.tuning).toEqual({ fittedAt: null, on: true, reviews: null });
  });

  it("keeps the learner's switch", async () => {
    const userId = await newLearner();
    const off = await updateSettings(db(), userId, { fsrsTuned: false });
    expect(off.tuning.on).toBe(false);
  });

  it("runs the daily jobs without throwing", async () => {
    await expect(
      runCron(instantAt("2027-05-11", 3 * 60, "UTC"))
    ).resolves.toBeUndefined();
  });
});
