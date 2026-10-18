import { answerCard } from "@rooted-ru/api/study/answer";
import type { CardAnswer } from "@rooted-ru/api/study/answer";
import { getSession, startSession } from "@rooted-ru/api/study/session";
import type { SessionView } from "@rooted-ru/api/study/view";
import { createDb } from "@rooted-ru/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { instantAt } from "./lifecycle/clock";
import { newLearnerId } from "./lifecycle/learner";
import { seedVocabulary } from "./lifecycle/run";

// Edges of a round: answers sent late (from the device's outbox after a
// reload, or offline) count at the time the learner gave them, within
// limits; words an editor holds mid-round drop out of it.

const ZONE = "Europe/London";
const db = () => createDb(env);

const answerFor = (session: SessionView, seq: number): CardAnswer => {
  const card = session.cards.find((c) => c.seq === seq);
  return card?.prompt === "intro"
    ? { choice: "learn", prompt: "intro" }
    : { prompt: "recall", remembered: true };
};

async function newRound(at: Date) {
  await seedVocabulary();
  const userId = await newLearnerId("late");
  const session = await startSession(
    db(),
    userId,
    { sessionId: crypto.randomUUID(), timeZone: ZONE },
    at,
    false
  );
  return { session, userId };
}

const loggedAt = async (sessionId: string, seq: number) => {
  const row = await env.DB.prepare(
    "select reviewed_at as at from review_log where session_id = ? and seq = ?"
  )
    .bind(sessionId, seq)
    .first<{ at: number }>();
  return row ? new Date(row.at) : null;
};

describe("late answers", () => {
  it("lands an answer given before midnight in a round that has expired", async () => {
    const evening = instantAt("2027-01-04", 23 * 60 + 50, ZONE);
    const { session, userId } = await newRound(evening);
    const answeredAt = new Date(evening.getTime() + 60_000);
    const nextMorning = instantAt("2027-01-05", 8 * 60, ZONE);
    const result = await answerCard(
      db(),
      userId,
      {
        answer: answerFor(session, 1),
        answeredAt,
        attempt: 0,
        seq: 1,
        sessionId: session.id,
      },
      nextMorning
    );
    expect(result.seq).toBe(1);
    expect(await loggedAt(session.id, 1)).toEqual(answeredAt);
  });

  it("refuses an answer given after the round expired", async () => {
    const evening = instantAt("2027-01-06", 23 * 60 + 50, ZONE);
    const { session, userId } = await newRound(evening);
    const afterMidnight = instantAt("2027-01-07", 5, ZONE);
    await expect(
      answerCard(
        db(),
        userId,
        {
          answer: answerFor(session, 1),
          answeredAt: afterMidnight,
          attempt: 0,
          seq: 1,
          sessionId: session.id,
        },
        afterMidnight
      )
    ).rejects.toThrow("session-expired");
  });

  it("never counts an answer in the future or before the one before it", async () => {
    const morning = instantAt("2027-01-08", 9 * 60, ZONE);
    const { session, userId } = await newRound(morning);
    const serverNow = new Date(morning.getTime() + 120_000);
    await answerCard(
      db(),
      userId,
      {
        answer: answerFor(session, 1),
        answeredAt: new Date(serverNow.getTime() + 3_600_000),
        attempt: 0,
        seq: 1,
        sessionId: session.id,
      },
      serverNow
    );
    expect(await loggedAt(session.id, 1)).toEqual(serverNow);
    await answerCard(
      db(),
      userId,
      {
        answer: answerFor(session, 2),
        answeredAt: morning,
        attempt: 0,
        seq: 2,
        sessionId: session.id,
      },
      new Date(serverNow.getTime() + 60_000)
    );
    expect(await loggedAt(session.id, 2)).toEqual(serverNow);
  });
});

describe("held words", () => {
  it("drops a word held mid-round from the resumed round", async () => {
    const morning = instantAt("2027-01-10", 9 * 60, ZONE);
    const { session, userId } = await newRound(morning);
    const target = session.cards.find((c) => c.seq === 2);
    expect(target).toBeDefined();
    await env.DB.prepare("update word set held_reason = 'test' where id = ?")
      .bind(target?.wordId)
      .run();
    try {
      const resumed = await getSession(
        db(),
        userId,
        session.id,
        new Date(morning.getTime() + 60_000)
      );
      const shown = resumed.cards.filter(
        (c) => c.wordId === target?.wordId && !c.answered
      );
      expect(shown).toEqual([]);
      expect(resumed.status).toBe("active");
    } finally {
      await env.DB.prepare("update word set held_reason = null where id = ?")
        .bind(target?.wordId)
        .run();
    }
  });
});
