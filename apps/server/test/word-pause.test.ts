import { listPaused } from "@rooted-ru/api/study/library";
import { pauseOf, pauseWord, unpauseWord } from "@rooted-ru/api/study/pause";
import { getSession, startSession } from "@rooted-ru/api/study/session";
import { createDb } from "@rooted-ru/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { instantAt } from "./lifecycle/clock";
import { newLearnerId } from "./lifecycle/learner";
import { seedVocabulary } from "./lifecycle/run";

// Learner controls: a paused, known or skipped word leaves rounds, keeps
// its memory state, and comes back on Resume (or tomorrow, when skipped).

const ZONE = "Europe/London";
const db = () => createDb(env);

async function firstRound(date: string) {
  await seedVocabulary();
  const userId = await newLearnerId("pause");
  const at = instantAt(date, 9 * 60, ZONE);
  const session = await startSession(
    db(),
    userId,
    { sessionId: crypto.randomUUID(), timeZone: ZONE },
    at,
    false
  );
  return { at, session, userId };
}

const roundOn = (userId: string, date: string) =>
  startSession(
    db(),
    userId,
    { sessionId: crypto.randomUUID(), timeZone: ZONE },
    instantAt(date, 9 * 60, ZONE),
    false
  );

const wordsIn = (session: { cards: { wordId: number }[] }) =>
  new Set(session.cards.map((card) => card.wordId));

describe("pausing a word", () => {
  it("drops its cards from the round and keeps it out of the next", async () => {
    const { at, session, userId } = await firstRound("2027-02-01");
    const wordId = session.cards[0]?.wordId ?? 0;
    await pauseWord(
      db(),
      userId,
      { reason: "paused", sessionId: session.id, wordId },
      at
    );
    const after = await getSession(db(), userId, session.id, at);
    const open = after.cards.filter((c) => c.wordId === wordId && !c.answered);
    expect(open).toEqual([]);
    expect(after.status).toBe("active");

    const next = await roundOn(userId, "2027-02-02");
    expect(wordsIn(next).has(wordId)).toBe(false);
    const paused = await listPaused(
      db(),
      userId,
      instantAt("2027-02-02", 9 * 60, ZONE)
    );
    expect(paused.map((w) => w.id)).toEqual([wordId]);

    await unpauseWord(db(), userId, wordId);
    const resumed = await roundOn(userId, "2027-02-03");
    expect(wordsIn(resumed).has(wordId)).toBe(true);
  });

  it("brings a word skipped today back tomorrow", async () => {
    const { at, session, userId } = await firstRound("2027-02-04");
    const wordId = session.cards[0]?.wordId ?? 0;
    const view = await pauseWord(db(), userId, { reason: "today", wordId }, at);
    expect(view.until).toEqual(instantAt("2027-02-05", 0, ZONE));
    const evening = instantAt("2027-02-04", 22 * 60, ZONE);
    expect(await pauseOf(db(), userId, wordId, evening)).toMatchObject({
      reason: "today",
    });
    const tomorrow = instantAt("2027-02-05", 9 * 60, ZONE);
    expect(await pauseOf(db(), userId, wordId, tomorrow)).toBeNull();
    expect(await listPaused(db(), userId, tomorrow)).toEqual([]);
  });

  it("ends a round once every word in it is set aside", async () => {
    const { at, session, userId } = await firstRound("2027-02-06");
    for (const wordId of wordsIn(session)) {
      // oxlint-disable-next-line no-await-in-loop -- one word at a time, like a learner
      await pauseWord(
        db(),
        userId,
        { reason: "today", sessionId: session.id, wordId },
        at
      );
    }
    const after = await getSession(db(), userId, session.id, at);
    expect(after.status).toBe("completed");
  });

  it("refuses a round that isn't the learner's", async () => {
    const { at, session } = await firstRound("2027-02-08");
    const other = await newLearnerId("pause-other");
    const wordId = session.cards[0]?.wordId ?? 0;
    await pauseWord(
      db(),
      other,
      { reason: "paused", sessionId: session.id, wordId },
      at
    );
    const rows = await env.DB.prepare(
      "select count(*) as n from study_session_card where session_id = ? and answered_at is not null"
    )
      .bind(session.id)
      .first<{ n: number }>();
    expect(rows?.n).toBe(0);
  });
});
