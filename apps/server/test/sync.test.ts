import { answerCard } from "@rooted-ru/api/study/answer";
import type { CardAnswer } from "@rooted-ru/api/study/answer";
import { offlinePack } from "@rooted-ru/api/study/pack";
import { buildOptions, planSession } from "@rooted-ru/api/study/plan";
import { getSession, startSession } from "@rooted-ru/api/study/session";
import { loadProfile } from "@rooted-ru/api/study/state";
import { syncRounds } from "@rooted-ru/api/study/sync";
import type { OfflineCard, OfflineRound } from "@rooted-ru/api/study/sync";
import {
  answerRound,
  emptyOfflineData,
  roundView,
  startRound,
  syncRound,
  undoRound,
} from "@rooted-ru/client/offline/round";
import type { OfflineData } from "@rooted-ru/client/offline/round";
import { createDb } from "@rooted-ru/db";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { signUp } from "./accounts";
import { newLearnerId } from "./lifecycle/learner";
import { seedVocabulary } from "./lifecycle/run";

// Offline rounds, synced (plan step 10). Each device round here is built
// the way a phone builds one, with the same planner and options, answered
// at its own times, and synced later: with a clock that's off, from two
// devices at once, and after Premium has lapsed.

const db = () => createDb(env);
const TIME_ZONE = "Europe/London";
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
// A Tuesday morning in London (BST).
const DAY0 = new Date("2027-06-15T08:00:00Z");
const at = (days: number, hours = 0) =>
  new Date(DAY0.getTime() + days * DAY_MS + hours * HOUR_MS);

beforeAll(async () => {
  await seedVocabulary();
});

async function learner(name = "offline"): Promise<string> {
  const userId = await newLearnerId(name);
  await env.DB.prepare(
    "insert into learner_profile (user_id, time_zone, onboarded_at) values (?, ?, ?) on conflict (user_id) do update set time_zone = excluded.time_zone"
  )
    .bind(userId, TIME_ZONE, DAY0.getTime() - DAY_MS)
    .run();
  return userId;
}

async function lemmaOf(wordId: number) {
  const row = await env.DB.prepare("select lemma from word where id = ?")
    .bind(wordId)
    .first<{ lemma: string }>();
  return row?.lemma ?? "";
}

/** A learner who knows every word: Learn it, the right option, Remembered. */
async function goodAnswer(card: {
  prompt: OfflineCard["prompt"];
  wordId: number;
  options?: number[] | null;
}): Promise<CardAnswer> {
  switch (card.prompt) {
    case "intro": {
      return { choice: "learn", prompt: "intro" };
    }
    case "check":
    case "listen": {
      return {
        choice: (card.options ?? []).indexOf(card.wordId),
        prompt: card.prompt,
      };
    }
    case "type": {
      return { prompt: "type", typed: await lemmaOf(card.wordId) };
    }
    default: {
      return { prompt: "recall", remembered: true };
    }
  }
}

/** The round a device builds offline at `start`, answered a card a minute. */
async function deviceRound(
  userId: string,
  start: Date,
  answeredAfter = (index: number) => (index + 1) * MINUTE_MS
): Promise<OfflineRound> {
  const profile = await loadProfile(db(), userId);
  if (!profile) {
    throw new Error("no profile");
  }
  const { built } = await planSession(db(), profile, start, false);
  const sessionId = crypto.randomUUID();
  const key = (index: number) => `${sessionId}:${index + 1}`;
  const options = await buildOptions(
    db(),
    built.cards.flatMap((card, index) =>
      card.prompt === "check" || card.prompt === "listen"
        ? [{ key: key(index), wordId: Number(card.wordId) }]
        : []
    )
  );
  const cards: OfflineCard[] = built.cards.map((card, index) => ({
    options: options.get(key(index)) ?? null,
    prompt: card.prompt,
    seq: index + 1,
    sortKey: index + 1,
    source: card.source,
    wordId: Number(card.wordId),
  }));
  const answers = await Promise.all(
    cards.map(async (card, index) => ({
      answer: await goodAnswer(card),
      answeredAt: new Date(start.getTime() + answeredAfter(index)),
      seq: card.seq,
    }))
  );
  return { answers, cards, sessionId, startedAt: start, timeZone: TIME_ZONE };
}

async function optionsOf(sessionId: string, seq: number) {
  const row = await env.DB.prepare(
    "select options from study_session_card where session_id = ? and seq = ?"
  )
    .bind(sessionId, seq)
    .first<{ options: string | null }>();
  return JSON.parse(row?.options ?? "null") as number[] | null;
}

/** A live round on another device, answered well, a card a minute. */
async function liveRound(userId: string, start: Date) {
  const sessionId = crypto.randomUUID();
  await startSession(
    db(),
    userId,
    { sessionId, timeZone: TIME_ZONE },
    start,
    false
  );
  const answered = new Map<number, Date>();
  let clock = start.getTime();
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- one card after another
    const session = await getSession(db(), userId, sessionId, new Date(clock));
    const [next] = session.cards
      .filter((card) => !card.answered)
      .toSorted((a, b) => a.sortKey - b.sortKey);
    if (!next) {
      return answered;
    }
    clock += MINUTE_MS;
    // oxlint-disable-next-line no-await-in-loop
    const options = await optionsOf(sessionId, next.seq);
    // oxlint-disable-next-line no-await-in-loop
    const answer = await goodAnswer({ ...next, options });
    // oxlint-disable-next-line no-await-in-loop
    await answerCard(
      db(),
      userId,
      { answer, attempt: 0, seq: next.seq, sessionId },
      new Date(clock)
    );
    answered.set(next.wordId, new Date(clock));
  }
}

interface StateRow {
  wordId: number;
  lastReview: number;
  due: number;
}

async function states(userId: string): Promise<Map<number, StateRow>> {
  const { results } = await env.DB.prepare(
    "select word_id as wordId, last_review as lastReview, due from user_word_state where user_id = ?"
  )
    .bind(userId)
    .all<StateRow>();
  return new Map(results.map((row) => [row.wordId, row]));
}

async function logsOf(sessionId: string) {
  const { results } = await env.DB.prepare(
    "select seq, word_id as wordId, rating, reviewed_at as reviewedAt from review_log where session_id = ? and kind = 'answer' order by seq"
  )
    .bind(sessionId)
    .all<{
      seq: number;
      wordId: number;
      rating: string | null;
      reviewedAt: number;
    }>();
  return results;
}

async function sessionRow(sessionId: string) {
  return await env.DB.prepare(
    "select status, local_date as localDate, created_at as createdAt from study_session where id = ?"
  )
    .bind(sessionId)
    .first<{ status: string; localDate: string; createdAt: number }>();
}

describe("an offline round, synced", () => {
  it("is replayed at the times it was answered", async () => {
    const userId = await learner();
    const round = await deviceRound(userId, at(0));
    const [synced] = await syncRounds(db(), userId, { rounds: [round] }, at(3));

    expect(synced).toMatchObject({
      applied: round.cards.length,
      skipped: [],
      status: "completed",
    });
    expect(await sessionRow(round.sessionId)).toMatchObject({
      createdAt: at(0).getTime(),
      localDate: "2027-06-15",
      status: "completed",
    });
    const logs = await logsOf(round.sessionId);
    expect(logs.map((log) => log.reviewedAt)).toEqual(
      round.answers.map((answer) => answer.answeredAt.getTime())
    );
    // Each word's schedule runs from when it was studied, not the sync.
    for (const [, state] of await states(userId)) {
      expect(state.lastReview).toBeLessThan(at(0, 1).getTime());
    }
  });

  it("changes nothing when the sync is retried", async () => {
    const userId = await learner();
    const round = await deviceRound(userId, at(0));
    await syncRounds(db(), userId, { rounds: [round] }, at(0, 2));
    const before = await states(userId);
    const [again] = await syncRounds(
      db(),
      userId,
      { rounds: [round] },
      at(0, 5)
    );
    expect(again?.status).toBe("completed");
    expect(await logsOf(round.sessionId)).toHaveLength(round.cards.length);
    expect(await states(userId)).toEqual(before);
  });

  it("doesn't stand in for today's live round", async () => {
    const userId = await learner();
    const round = await deviceRound(userId, at(0));
    round.answers = round.answers.slice(0, 2);
    const [synced] = await syncRounds(
      db(),
      userId,
      { rounds: [round] },
      at(0, 1)
    );
    expect(synced).toMatchObject({ applied: 2, status: "left" });
    // Back online the same day, a new round starts as usual.
    const live = await startSession(
      db(),
      userId,
      { sessionId: crypto.randomUUID(), timeZone: TIME_ZONE },
      at(0, 2),
      false
    );
    expect(live.status).toBe("active");
    expect(live.id).not.toBe(round.sessionId);
  });
});

describe("device clocks", () => {
  it("corrects a clock that runs three hours fast", async () => {
    const userId = await learner();
    const skew = 3 * HOUR_MS;
    // The device thinks it's 11:00 when it's 08:00.
    const round = await deviceRound(userId, at(0));
    const fast: OfflineRound = {
      ...round,
      answers: round.answers.map((answer) => ({
        ...answer,
        answeredAt: new Date(answer.answeredAt.getTime() + skew),
      })),
      startedAt: new Date(round.startedAt.getTime() + skew),
    };
    const syncAt = at(0, 2);
    await syncRounds(
      db(),
      userId,
      { deviceNow: new Date(syncAt.getTime() + skew), rounds: [fast] },
      syncAt
    );
    const logs = await logsOf(round.sessionId);
    expect(logs.map((log) => log.reviewedAt)).toEqual(
      round.answers.map((answer) => answer.answeredAt.getTime())
    );
  });

  it("never takes an answer from the future, and keeps them in order", async () => {
    const userId = await learner();
    const syncAt = at(0, 1);
    // A clock a day fast, and no deviceNow to correct it by.
    const round = await deviceRound(userId, at(1));
    // The last answer claims an earlier time than the one before it.
    const last = round.answers.at(-1);
    if (last) {
      last.answeredAt = at(0);
    }
    await syncRounds(db(), userId, { rounds: [round] }, syncAt);
    const logs = await logsOf(round.sessionId);
    expect(logs.length).toBe(round.cards.length);
    for (const [index, log] of logs.entries()) {
      expect(log.reviewedAt).toBeLessThanOrEqual(syncAt.getTime());
      expect(log.reviewedAt).toBeGreaterThanOrEqual(
        logs[index - 1]?.reviewedAt ?? 0
      );
    }
  });

  it("stops at midnight, like a live round", async () => {
    const userId = await learner();
    // Started 23:50 London time, answered a card every five minutes.
    const late = new Date("2027-06-15T22:50:00Z");
    const round = await deviceRound(
      userId,
      late,
      (index) => (index + 1) * 5 * MINUTE_MS
    );
    const [synced] = await syncRounds(db(), userId, { rounds: [round] }, at(2));
    expect(synced?.status).toBe("left");
    expect(synced?.applied).toBe(1);
    expect(synced?.skipped[0]?.reason).toBe("session-expired");
  });

  it("refuses a round from more than a month ago", async () => {
    const userId = await learner();
    const round = await deviceRound(userId, at(0));
    const [synced] = await syncRounds(
      db(),
      userId,
      { rounds: [round] },
      at(31)
    );
    expect(synced?.status).toBe("refused");
    expect(await sessionRow(round.sessionId)).toBeNull();
  });
});

describe("two devices", () => {
  // Two devices over several simulated days: slow on a loaded machine.
  it("lets the later review set the schedule, and logs the earlier one", async () => {
    const userId = await learner();
    // Day 0: the first round, online. Day 1: the phone studies offline at
    // 09:00; the laptop studies online at 12:00; the phone syncs at 13:00.
    await liveRound(userId, at(0));
    const phone = await deviceRound(userId, at(1, 1));
    const laptop = await liveRound(userId, at(1, 4));
    const afterLaptop = await states(userId);

    const [synced] = await syncRounds(
      db(),
      userId,
      { rounds: [phone] },
      at(1, 5)
    );
    expect(synced?.status).toBe("completed");

    const now = await states(userId);
    const logs = await logsOf(phone.sessionId);
    const both = phone.cards.filter((card) => laptop.has(card.wordId));
    expect(both.length).toBeGreaterThan(0);
    for (const card of both) {
      expect(now.get(card.wordId)).toEqual(afterLaptop.get(card.wordId));
    }
    const rated = logs.filter((log) => laptop.has(log.wordId) && log.rating);
    expect(rated.length).toBeGreaterThan(0);
    for (const log of rated) {
      expect(log.reviewedAt).toBeLessThan(at(1, 2).getTime());
    }
    // Words only the phone studied take the phone's times.
    for (const card of phone.cards.filter((c) => !laptop.has(c.wordId))) {
      const state = now.get(card.wordId);
      if (state) {
        expect(state.lastReview).toBeLessThan(at(1, 2).getTime());
      }
    }
  }, 60_000);
});

describe("what a device sends", () => {
  it("drops cards it couldn't have built, and refuses another learner's round", async () => {
    const userId = await learner();
    const round = await deviceRound(userId, at(0));
    const [first] = round.cards;
    if (!first) {
      throw new Error("empty round");
    }
    const forged: OfflineRound = {
      ...round,
      // A repeat of a word no earlier card showed.
      cards: [
        ...round.cards,
        {
          addedBy: first.seq,
          prompt: "recall",
          seq: 99,
          sortKey: 0.5,
          source: "repeat",
          wordId: first.wordId + 1,
        },
      ],
    };
    const [synced] = await syncRounds(
      db(),
      userId,
      { rounds: [forged] },
      at(0, 1)
    );
    expect(synced?.status).toBe("completed");
    const logs = await logsOf(round.sessionId);
    expect(logs.some((log) => log.seq === 99)).toBe(false);

    const other = await learner("other");
    const [stolen] = await syncRounds(
      db(),
      other,
      { rounds: [round] },
      at(0, 2)
    );
    expect(stolen?.status).toBe("refused");
  });
});

/**
 * A synced round ends at its local midnight, so a start in the last half
 * hour before one would cut the round short. Moves it an hour earlier.
 */
function clearOfMidnight(start: Date): Date {
  const [hour, minute] = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  })
    .format(start)
    .split(":")
    .map(Number);
  return hour === 23 && (minute ?? 0) >= 30
    ? new Date(start.getTime() - HOUR_MS)
    : start;
}

describe("Premium lapsing while offline", () => {
  it("still takes the Type and Listen cards studied while it lasted", async () => {
    const response = await signUp("lapsed");
    const cookie = response.headers
      .getSetCookie()
      .map((value: string) => value.split(";")[0])
      .join("; ");
    const { user } = (await response.json()) as { user: { id: string } };
    await env.DB.prepare(
      "insert into learner_profile (user_id, time_zone, onboarded_at, type_answers, listen_cards) values (?, ?, ?, 1, 1)"
    )
      .bind(user.id, TIME_ZONE, Date.now())
      .run();
    // Words the learner has met, then a round of extras from the pack.
    const start = clearOfMidnight(new Date(Date.now() - 2 * HOUR_MS));
    const met = await liveRound(user.id, new Date(start.getTime() - DAY_MS));
    const [typeWord, listenWord] = [...met.keys()];
    if (!(typeWord && listenWord)) {
      throw new Error("too few words met");
    }
    const options = await buildOptions(db(), [
      { key: "listen", wordId: listenWord },
    ]);
    const cards: OfflineCard[] = [
      { prompt: "type", seq: 1, sortKey: 1, source: "due", wordId: typeWord },
      {
        options: options.get("listen") ?? null,
        prompt: "listen",
        seq: 2,
        sortKey: 2,
        source: "due",
        wordId: listenWord,
      },
    ];
    const answers = await Promise.all(
      cards.map(async (card) => ({
        answer: await goodAnswer(card),
        answeredAt: new Date(start.getTime() + card.seq * MINUTE_MS),
        seq: card.seq,
      }))
    );
    const sessionId = crypto.randomUUID();

    const response2 = await exports.default.fetch(
      "http://localhost:3000/rpc/study/sync",
      {
        body: JSON.stringify({
          json: {
            rounds: [
              {
                answers,
                cards,
                sessionId,
                startedAt: start,
                timeZone: TIME_ZONE,
              },
            ],
          },
        }),
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin: "http://localhost:3001",
        },
        method: "POST",
      }
    );
    expect(response2.status).toBe(200);
    const body = (await response2.json()) as {
      json: { status: string; applied: number }[];
    };
    expect(body.json[0]).toMatchObject({ applied: 2, status: "completed" });
    const logs = await logsOf(sessionId);
    expect(logs.map((log) => log.rating)).toEqual(["good", "good"]);
  });
});

describe("a round from the offline pack", () => {
  it("leaves the device's words where the server ends up", async () => {
    const userId = await learner();
    // A first round online, then a pack for the week.
    await liveRound(userId, at(0));
    let data: OfflineData = {
      ...emptyOfflineData(),
      pack: await offlinePack(db(), userId, at(0, 3), false),
    };
    expect(data.pack?.due.length).toBeGreaterThan(0);

    // Next morning, offline: a round on the device, with one undo.
    let clock = at(1).getTime();
    const sessionId = crypto.randomUUID();
    ({ data } = startRound(
      data,
      { sessionId, timeZone: TIME_ZONE },
      new Date(clock)
    ));
    let undone = false;
    for (;;) {
      const { pack } = data;
      if (!pack) {
        throw new Error("no pack");
      }
      const round = data.rounds.find((r) => r.id === sessionId);
      const view = round ? roundView(round, pack) : null;
      const next = view?.cards.find((card) => !card.answered);
      if (!(round && next)) {
        break;
      }
      clock += MINUTE_MS;
      const card = round.cards.find((c) => c.seq === next.seq);
      // oxlint-disable-next-line no-await-in-loop
      const answer = await goodAnswer({
        options: card?.options,
        prompt: next.prompt,
        wordId: next.wordId,
      });
      const attempt = round.attempts[next.seq] ?? 0;
      ({ data } = answerRound(
        data,
        { answer, attempt, seq: next.seq, sessionId },
        new Date(clock)
      ));
      if (!undone && next.prompt === "intro") {
        undone = true;
        ({ data } = undoRound(
          data,
          { seq: next.seq, sessionId },
          new Date(clock)
        ));
      }
    }
    const round = data.rounds.find((r) => r.id === sessionId);
    expect(round?.status).toBe("completed");
    expect(undone).toBe(true);

    // Back online: the server replays it and agrees with the device.
    if (!round) {
      throw new Error("no round");
    }
    const [synced] = await syncRounds(
      db(),
      userId,
      { rounds: [syncRound(round)] },
      at(1, 6)
    );
    expect(synced).toMatchObject({ skipped: [], status: "completed" });
    const server = await states(userId);
    expect(Object.keys(data.states).length).toBeGreaterThan(3);
    for (const [wordId, state] of Object.entries(data.states)) {
      const stored = server.get(Number(wordId));
      expect(stored?.lastReview).toBe(state?.lastReview.getTime());
      expect(stored?.due).toBe(state?.due.getTime());
    }
  });
});
