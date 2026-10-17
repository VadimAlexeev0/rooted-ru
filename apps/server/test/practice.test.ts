import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { signUp } from "./accounts";

// Practice (M11): Match rounds from studied words, logged to practice_log
// without touching the schedule.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";

function post(pathname: string, json: unknown, cookie: string) {
  return exports.default.fetch(`${BASE}${pathname}`, {
    body: JSON.stringify(pathname.startsWith("/rpc/") ? { json } : json),
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: ORIGIN,
    },
    method: "POST",
  });
}

async function newLearner(): Promise<string> {
  const response = await signUp();
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((value: string) => value.split(";")[0])
    .join("; ");
}

async function rpc(cookie: string, path: string, json: unknown = {}) {
  const response = await post(`/rpc/${path}`, json, cookie);
  const body = (await response.json()) as { json: unknown };
  return { body: body.json as never, status: response.status };
}

async function call<T>(cookie: string, path: string, json: unknown = {}) {
  const { body, status } = await rpc(cookie, path, json);
  expect(status, JSON.stringify(body)).toBe(200);
  return body as T;
}

interface Round {
  words: { id: number; lemma: string; gloss: string }[];
}

async function userIdOf(cookie: string) {
  const me = await call<{ id: string }>(cookie, "me");
  return me.id;
}

/** Gives the learner `count` studied words, as if reviewed yesterday. */
async function study(userId: string, count: number) {
  await env.DB.prepare(
    `insert into user_word_state (user_id, word_id, phase, stability, difficulty, due, last_review, scheduled_days, learning_step, reps, lapses, engine_version, write_key)
     select ?, id, 'review', 3, 5, ?, ?, 3, 0, 2, 0, 'test', 'test' from word where review = 'approved' order by frequency_rank limit ?`
  )
    .bind(userId, Date.now() + 2 * 86_400_000, Date.now() - 86_400_000, count)
    .run();
}

async function stateSnapshot(userId: string) {
  const { results } = await env.DB.prepare(
    "select word_id, row_version, due from user_word_state where user_id = ? order by word_id"
  )
    .bind(userId)
    .all();
  return results;
}

beforeAll(async () => {
  const statements = buildSeedSql(fixtureContent(), credits, {
    approve: true,
    run: "test",
  });
  await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));
});

describe("match", () => {
  it("has no round for a learner who hasn't studied", async () => {
    const cookie = await newLearner();
    expect(await call<Round>(cookie, "practice/match")).toEqual({ words: [] });
  });

  it("deals studied words with distinct meanings", async () => {
    const cookie = await newLearner();
    await study(await userIdOf(cookie), 12);
    const round = await call<Round>(cookie, "practice/match");
    expect(round.words.length).toBeGreaterThanOrEqual(3);
    expect(round.words.length).toBeLessThanOrEqual(5);
    const glosses = round.words.map((w) => w.gloss.toLowerCase());
    expect(new Set(glosses).size).toBe(glosses.length);
  });

  it("logs results without moving the schedule", async () => {
    const cookie = await newLearner();
    const userId = await userIdOf(cookie);
    await study(userId, 12);
    const before = await stateSnapshot(userId);
    const round = await call<Round>(cookie, "practice/match");
    const results = round.words.map((w, index) => ({
      correct: index > 0,
      durationMs: 1200,
      wordId: w.id,
    }));
    expect(
      await call(cookie, "practice/log", { mode: "match", results })
    ).toEqual({ logged: results.length });
    const logged = await env.DB.prepare(
      "select count(*) as n, sum(correct) as right from practice_log where user_id = ? and mode = 'match'"
    )
      .bind(userId)
      .first<{ n: number; right: number }>();
    expect(logged).toEqual({ n: results.length, right: results.length - 1 });
    expect(await stateSnapshot(userId)).toEqual(before);
  });

  it("drops words learners can't see", async () => {
    const cookie = await newLearner();
    const held = await env.DB.prepare(
      "select id from word where slug = 'moskva'"
    ).first<{ id: number }>();
    expect(
      await call(cookie, "practice/log", {
        mode: "match",
        results: [{ correct: true, wordId: held?.id }],
      })
    ).toEqual({ logged: 0 });
  });
});

describe("alphabet", () => {
  it("logs a drill as practice with no words", async () => {
    const cookie = await newLearner();
    const userId = await userIdOf(cookie);
    const results = [
      { correct: true, durationMs: 900 },
      { correct: false },
      { correct: true },
    ];
    expect(await call(cookie, "practice/alphabet", { results })).toEqual({
      logged: 3,
    });
    const logged = await env.DB.prepare(
      "select count(*) as n, sum(correct) as right, count(word_id) as words from practice_log where user_id = ? and mode = 'alphabet'"
    )
      .bind(userId)
      .first<{ n: number; right: number; words: number }>();
    expect(logged).toEqual({ n: 3, right: 2, words: 0 });
  });
});
