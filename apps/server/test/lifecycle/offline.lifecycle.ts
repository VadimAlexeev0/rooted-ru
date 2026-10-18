/* oxlint-disable no-await-in-loop -- a learner's days and answers happen one after another */
import { answerCard } from "@rooted-ru/api/study/answer";
import type { CardAnswer } from "@rooted-ru/api/study/answer";
import { offlinePack } from "@rooted-ru/api/study/pack";
import { getSession, startSession } from "@rooted-ru/api/study/session";
import { syncRounds } from "@rooted-ru/api/study/sync";
import {
  answerRound,
  emptyOfflineData,
  startRound,
  stateOf,
  syncRound,
} from "@rooted-ru/client/offline/round";
import type { LocalCard, OfflineData } from "@rooted-ru/client/offline/round";
import { createDb } from "@rooted-ru/db";
import { defaultConfig, predictRecall } from "@rooted-ru/study-engine";
import type { WordState } from "@rooted-ru/study-engine";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { DAY_MS, HOUR_MS } from "./clock";
import { newLearnerId, prng } from "./learner";
import { seedVocabulary } from "./run";

// A commuter over 60 days (plan step 11): on weekdays the phone has no
// signal on the morning train, so the round comes from the offline pack and
// syncs that evening, when a fresh pack comes down; at weekends the round
// is online. After every sync the server must have landed each word where
// the phone did, and every day must count.

const TIME_ZONE = "Europe/London";
const DAYS = 60;
// Monday 7 June 2027, 08:00 in London (BST).
const START = new Date("2027-06-07T07:00:00Z");
const db = () => createDb(env);

interface Problems {
  list: string[];
  add: (message: string) => void;
}

function problems(): Problems {
  const list: string[] = [];
  return {
    add: (message) => {
      if (list.length < 50) {
        list.push(message);
      }
    },
    list,
  };
}

/** The odds of recalling a word: what FSRS predicts, else a fresh word's. */
const chanceOf = (state: WordState | null, now: Date) =>
  state ? predictRecall(state, now, defaultConfig) : 0.8;

/** The learner's answer, recalled with the given odds, a wrong pick else. */
function decide(
  card: {
    prompt: LocalCard["prompt"];
    wordId: number;
    options: number[] | null;
  },
  chance: number,
  random: () => number,
  lemma: string
): CardAnswer {
  if (card.prompt === "intro") {
    return { choice: "learn", prompt: "intro" };
  }
  const recalled = random() < chance;
  if (card.prompt === "recall") {
    return { prompt: "recall", remembered: recalled };
  }
  if (card.prompt === "type") {
    return { prompt: "type", typed: recalled ? lemma : "ъъъ" };
  }
  const options = card.options ?? [];
  const right = options.indexOf(card.wordId);
  const choice = recalled ? right : (right + 1) % Math.max(options.length, 1);
  return { choice, prompt: card.prompt === "listen" ? "listen" : "check" };
}

async function serverStates(userId: string) {
  const { results } = await env.DB.prepare(
    "select word_id as wordId, last_review as lastReview, due, stability from user_word_state where user_id = ?"
  )
    .bind(userId)
    .all<{
      wordId: number;
      lastReview: number;
      due: number;
      stability: number;
    }>();
  return new Map(results.map((row) => [row.wordId, row]));
}

async function lemmaOf(wordId: number) {
  const row = await env.DB.prepare("select lemma from word where id = ?")
    .bind(wordId)
    .first<{ lemma: string }>();
  return row?.lemma ?? "";
}

/** A morning round on the train, from the pack, a card every 40 seconds. */
async function phoneRound(
  data: OfflineData,
  start: Date,
  random: () => number,
  found: Problems
): Promise<{ data: OfflineData; id: string } | null> {
  const id = crypto.randomUUID();
  let next = data;
  try {
    ({ data: next } = startRound(
      next,
      { sessionId: id, timeZone: TIME_ZONE },
      start
    ));
  } catch {
    return null;
  }
  let clock = start.getTime();
  for (let guard = 0; guard < 200; guard += 1) {
    const round = next.rounds.find((r) => r.id === id);
    const card = round?.cards
      .filter((c) => c.answeredAt === null)
      .toSorted((a, b) => a.sortKey - b.sortKey)[0];
    if (!(round && card)) {
      break;
    }
    clock += 40_000;
    const now = new Date(clock);
    const answer = decide(
      card,
      chanceOf(stateOf(next, card.wordId), now),
      random,
      await lemmaOf(card.wordId)
    );
    try {
      ({ data: next } = answerRound(
        next,
        { answer, attempt: 0, seq: card.seq, sessionId: id },
        now
      ));
    } catch (error) {
      found.add(
        `phone answer ${card.seq} at ${now.toISOString()}: ${String(error)}`
      );
      break;
    }
  }
  return { data: next, id };
}

/** A weekend round online, through the live answer path. */
async function onlineRound(userId: string, start: Date, random: () => number) {
  const sessionId = crypto.randomUUID();
  try {
    await startSession(
      db(),
      userId,
      { sessionId, timeZone: TIME_ZONE },
      start,
      false
    );
  } catch {
    return;
  }
  let clock = start.getTime();
  for (let guard = 0; guard < 200; guard += 1) {
    const session = await getSession(db(), userId, sessionId, new Date(clock));
    const [card] = session.cards
      .filter((c) => !c.answered)
      .toSorted((a, b) => a.sortKey - b.sortKey);
    if (!card) {
      return;
    }
    clock += 40_000;
    const now = new Date(clock);
    const row = await env.DB.prepare(
      "select options from study_session_card where session_id = ? and seq = ?"
    )
      .bind(sessionId, card.seq)
      .first<{ options: string | null }>();
    // Online, the learner remembers about as often as FSRS aims for.
    const answer = decide(
      {
        ...card,
        options: JSON.parse(row?.options ?? "null") as number[] | null,
      },
      0.9,
      random,
      await lemmaOf(card.wordId)
    );
    await answerCard(
      db(),
      userId,
      { answer, attempt: 0, seq: card.seq, sessionId },
      now
    );
  }
}

describe("a commuter who studies offline on weekdays, 60 days", () => {
  it("syncs every round, agrees with the server and keeps every day", async () => {
    await seedVocabulary();
    const random = prng(2027);
    const found = problems();
    const userId = await newLearnerId("commuter");
    await env.DB.prepare(
      "insert into learner_profile (user_id, time_zone, onboarded_at, starting_point) values (?, ?, ?, 'none') on conflict (user_id) do update set time_zone = excluded.time_zone"
    )
      .bind(userId, TIME_ZONE, START.getTime() - DAY_MS)
      .run();

    // The pack comes down the evening before the first commute.
    let data: OfflineData = {
      ...emptyOfflineData(),
      pack: await offlinePack(
        db(),
        userId,
        new Date(START.getTime() - 12 * HOUR_MS),
        false
      ),
    };
    let phoneRounds = 0;

    for (let day = 0; day < DAYS; day += 1) {
      const morning = new Date(START.getTime() + day * DAY_MS);
      const weekday = morning.getUTCDay() % 6 !== 0;
      if (!weekday) {
        const start = new Date(morning.getTime() + 2 * HOUR_MS);
        await onlineRound(userId, start, random);
        // Studying online marks the pack stale, so the app replaces it
        // once the round is over (packStale in the offline store).
        data = {
          ...emptyOfflineData(),
          pack: await offlinePack(
            db(),
            userId,
            new Date(start.getTime() + 2 * HOUR_MS),
            false
          ),
        };
        continue;
      }
      const studied = await phoneRound(data, morning, random, found);
      if (!studied) {
        found.add(`day ${day}: no round from the pack`);
        continue;
      }
      ({ data } = studied);
      phoneRounds += 1;

      // That evening, back on Wi-Fi: sync, check, and a fresh pack.
      const evening = new Date(morning.getTime() + 11 * HOUR_MS);
      const round = data.rounds.find((r) => r.id === studied.id);
      if (!round) {
        continue;
      }
      const [synced] = await syncRounds(
        db(),
        userId,
        { deviceNow: evening, rounds: [syncRound(round)] },
        evening
      );
      if (synced?.status !== "completed" || synced.skipped.length > 0) {
        found.add(`day ${day}: synced ${JSON.stringify(synced)}`);
      }
      const server = await serverStates(userId);
      for (const [wordId, state] of Object.entries(data.states)) {
        const stored = server.get(Number(wordId));
        if (
          stored?.lastReview !== state?.lastReview.getTime() ||
          stored?.due !== state?.due.getTime()
        ) {
          found.add(
            `day ${day}: word ${wordId} phone due ${state?.due.toISOString()}, server ${stored ? new Date(stored.due).toISOString() : "none"}`
          );
        }
      }
      data = {
        ...emptyOfflineData(),
        pack: await offlinePack(db(), userId, evening, false),
      };
    }

    expect(found.list).toEqual([]);
    expect(phoneRounds).toBeGreaterThan(40);

    // Every day has a completed round on its own local date.
    const { results } = await env.DB.prepare(
      "select distinct local_date as day from study_session where user_id = ? and status = 'completed'"
    )
      .bind(userId)
      .all<{ day: string }>();
    expect(results.length).toBe(DAYS);

    const words = await serverStates(userId);
    expect(words.size).toBeGreaterThan(100);
    // Reviews keep up: little is overdue by more than a few days.
    const end = START.getTime() + DAYS * DAY_MS;
    const overdue = [...words.values()].filter(
      (state) => state.due < end - 3 * DAY_MS
    );
    expect(overdue.length).toBeLessThan(words.size / 10);
  });
});
