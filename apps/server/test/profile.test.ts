import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { signUp } from "./accounts";

// Onboarding, settings, progress and account deletion (M6) against a local
// D1 with the real migrations.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";
const TIME_ZONE = "Europe/London";

interface Card {
  seq: number;
  prompt: "intro" | "check" | "recall";
  wordId: number;
  answered: boolean;
}

interface Session {
  id: string;
  status: string;
  cards: Card[];
}

interface Profile {
  onboarded: boolean;
  cyrillic: string | null;
  startingPoint: string | null;
  dailyGoal: number;
  sessionLength: string;
  targetRecall: number;
  level: { frontier: number; signals: number } | null;
}

interface Progress {
  recallToday: number;
  studiedWords: number;
  recallHistory: { date: string; recall: number }[];
  stages: Record<string, number>;
  streak: number;
  calendar: { date: string; sessions: number }[];
  forecast: { date: string; due: number }[];
  level: { frontier: number } | null;
}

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

async function statusOf(cookie: string, path: string, json: unknown = {}) {
  const { status } = await rpc(cookie, path, json);
  return status;
}

async function call<T>(cookie: string, path: string, json: unknown = {}) {
  const { body, status } = await rpc(cookie, path, json);
  expect(status, JSON.stringify(body)).toBe(200);
  return body as T;
}

async function correctChoice(sessionId: string, card: Card) {
  const row = await env.DB.prepare(
    "select options from study_session_card where session_id = ? and seq = ?"
  )
    .bind(sessionId, card.seq)
    .first<{ options: string }>();
  return (JSON.parse(row?.options ?? "[]") as number[]).indexOf(card.wordId);
}

/** Plays a whole session, answering everything well. */
async function finishSession(cookie: string) {
  let session = await call<Session>(cookie, "study/start", {
    sessionId: crypto.randomUUID(),
    timeZone: TIME_ZONE,
  });
  for (let n = 0; n < 80 && session.status === "active"; n += 1) {
    const card = session.cards.find((c) => !c.answered);
    if (!card) {
      break;
    }
    let answer: unknown = { prompt: "recall", remembered: true };
    if (card.prompt === "intro") {
      answer = { choice: "learn", prompt: "intro" };
    } else if (card.prompt === "check") {
      // oxlint-disable-next-line no-await-in-loop -- cards go in order
      const choice = await correctChoice(session.id, card);
      answer = { choice, prompt: "check" };
    }
    // oxlint-disable-next-line no-await-in-loop
    await call(cookie, "study/answer", {
      answer,
      seq: card.seq,
      sessionId: session.id,
    });
    // oxlint-disable-next-line no-await-in-loop
    session = await call<Session>(cookie, "study/session", {
      sessionId: session.id,
    });
  }
  expect(session.status).toBe("completed");
}

beforeAll(async () => {
  const statements = buildSeedSql(fixtureContent(), credits, {
    approve: true,
    run: "test",
  });
  await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));
});

describe("onboarding and settings", () => {
  it("start with defaults and no onboarding", async () => {
    const cookie = await newLearner();
    expect(await call<Profile>(cookie, "profile/get")).toMatchObject({
      dailyGoal: 1,
      level: null,
      onboarded: false,
      sessionLength: "standard",
    });
  });

  it("record onboarding answers and seed the level from them", async () => {
    const cookie = await newLearner();
    const profile = await call<Profile>(cookie, "profile/onboard", {
      cyrillic: "little",
      dailyGoal: 2,
      startingPoint: "basics",
      timeZone: TIME_ZONE,
    });
    expect(profile).toMatchObject({
      cyrillic: "little",
      dailyGoal: 2,
      onboarded: true,
      startingPoint: "basics",
    });
    expect(profile.level?.frontier).toBeGreaterThan(0);

    const today = await call<{ goal: { target: number } }>(
      cookie,
      "study/today",
      { timeZone: TIME_ZONE }
    );
    expect(today.goal.target).toBe(2);
  });

  it("record the pledge and motivation, and queue starter words", async () => {
    // The fixture's one set stands in for the culture starter set.
    await env.DB.prepare(
      "update collection set slug = 'music' where slug = 'books'"
    ).run();
    try {
      const cookie = await newLearner();
      const profile = await call<
        Profile & {
          motivation: string | null;
          commitment: { days: number; startedOn: string } | null;
        }
      >(cookie, "profile/onboard", {
        commitDays: 7,
        cyrillic: "yes",
        dailyGoal: 1,
        motivation: "culture",
        startingPoint: "none",
        timeZone: TIME_ZONE,
      });
      expect(profile.motivation).toBe("culture");
      expect(profile.commitment?.days).toBe(7);

      const today = await call<{
        commitment: { day: number; days: number; studiedDays: number } | null;
        next: { deck: { preview: { lemma: string }[] } } | null;
      }>(cookie, "study/today", { timeZone: TIME_ZONE });
      expect(today.commitment).toEqual({ day: 1, days: 7, studiedDays: 0 });
      // Starter words come first among the round's new words.
      const first = today.next?.deck.preview.map((item) => item.lemma) ?? [];
      expect(first.slice(0, 3).toSorted()).toEqual(
        ["кни́га", "прочита́ть", "чита́ть"].toSorted()
      );
    } finally {
      await env.DB.prepare(
        "update collection set slug = 'books' where slug = 'music'"
      ).run();
    }
  });

  it("let a learner skip onboarding", async () => {
    const cookie = await newLearner();
    const profile = await call<Profile>(cookie, "profile/skipOnboarding", {
      timeZone: TIME_ZONE,
    });
    expect(profile).toMatchObject({ dailyGoal: 1, onboarded: true });
  });

  it("keep reminder emails off unless the learner picks a time", async () => {
    const quiet = await newLearner();
    const off = await call<{ reminders: unknown }>(quiet, "profile/onboard", {
      cyrillic: "yes",
      dailyGoal: 1,
      startingPoint: "none",
      timeZone: TIME_ZONE,
    });
    expect(off.reminders).toEqual({ email: false, hour: 18 });

    const keen = await newLearner();
    const on = await call<{ reminders: unknown }>(keen, "profile/onboard", {
      cyrillic: "yes",
      dailyGoal: 1,
      emailReminders: true,
      reminderHour: 8,
      startingPoint: "none",
      timeZone: TIME_ZONE,
    });
    expect(on.reminders).toEqual({ email: true, hour: 8 });
    const moved = await call<{ reminders: unknown }>(keen, "profile/update", {
      reminderHour: 21,
    });
    expect(moved.reminders).toEqual({ email: true, hour: 21 });
    expect(await statusOf(keen, "profile/update", { reminderHour: 24 })).toBe(
      400
    );
  });

  it("change settings and refuse values out of range", async () => {
    const cookie = await newLearner();
    const profile = await call<Profile>(cookie, "profile/update", {
      sessionLength: "short",
      targetRecall: 0.85,
    });
    expect(profile).toMatchObject({
      onboarded: false,
      sessionLength: "short",
      targetRecall: 0.85,
    });
    expect(await statusOf(cookie, "profile/update", { dailyGoal: 9 })).toBe(
      400
    );
    expect(
      await statusOf(cookie, "profile/update", { targetRecall: 0.5 })
    ).toBe(400);

    const session = await call<Session>(cookie, "study/start", {
      sessionId: crypto.randomUUID(),
      timeZone: TIME_ZONE,
    });
    expect(session.cards.length).toBeLessThanOrEqual(13);
  });
});

describe("progress", () => {
  it("is empty for a new learner", async () => {
    const cookie = await newLearner();
    const view = await call<Progress>(cookie, "progress/get", {
      timeZone: TIME_ZONE,
    });
    expect(view.recallHistory).toHaveLength(90);
    expect(view.calendar).toHaveLength(112);
    expect(view.forecast).toHaveLength(7);
    expect(view).toMatchObject({ recallToday: 0, streak: 0, studiedWords: 0 });
  });

  it("shows a finished session in recall, stages, calendar and forecast", async () => {
    const cookie = await newLearner();
    await finishSession(cookie);
    const view = await call<Progress>(cookie, "progress/get", {
      timeZone: TIME_ZONE,
    });
    expect(view.studiedWords).toBeGreaterThan(0);
    expect(view.recallHistory.at(-1)?.recall).toBe(view.recallToday);
    expect(view.recallHistory[0]?.recall).toBe(0);
    expect(view.calendar.at(-1)?.sessions).toBe(1);
    expect(view.streak).toBe(1);
    const staged = Object.values(view.stages).reduce((a, b) => a + b, 0);
    expect(staged).toBe(view.studiedWords);
    const due = view.forecast.reduce((sum, day) => sum + day.due, 0);
    expect(due).toBeLessThanOrEqual(view.studiedWords);

    const learning = await call<{ items: { slug: string }[]; total: number }>(
      cookie,
      "progress/stage",
      { stage: "learning" }
    );
    expect(learning.total).toBe(view.stages.learning);
    expect(learning.items.length).toBe(Math.min(50, learning.total));
  });
});

describe("account deletion", () => {
  it("needs the typed confirmation", async () => {
    const cookie = await newLearner();
    expect(
      await statusOf(cookie, "profile/deleteAccount", { confirm: "delete" })
    ).toBe(400);
  });

  it("removes the learner and their learning data", async () => {
    const cookie = await newLearner();
    const { id } = await call<{ id: string }>(cookie, "me");
    await finishSession(cookie);
    await call(cookie, "profile/deleteAccount", { confirm: "DELETE" });

    const counts = await env.DB.batch([
      env.DB.prepare("select count(*) as n from user where id = ?").bind(id),
      env.DB.prepare(
        "select count(*) as n from user_word_state where user_id = ?"
      ).bind(id),
      env.DB.prepare(
        "select count(*) as n from review_log where user_id = ?"
      ).bind(id),
      env.DB.prepare(
        "select count(*) as n from study_session where user_id = ?"
      ).bind(id),
      env.DB.prepare(
        "select count(*) as n from session where user_id = ?"
      ).bind(id),
    ]);
    for (const result of counts) {
      expect((result.results[0] as { n: number }).n).toBe(0);
    }
    expect(await statusOf(cookie, "me")).toBe(401);
  });
});

describe("download my data", () => {
  it("returns the learner's study, with words named and no secrets", async () => {
    const cookie = await newLearner();
    const { id } = await call<{ id: string }>(cookie, "me");
    await finishSession(cookie);

    const data = await call<{
      account: { id: string } | null;
      reviewLog: { wordId: number }[];
      wordStates: { wordId: number }[];
      studySessions: unknown[];
      signIns: { sessions: Record<string, unknown>[] };
      words: Record<string, string>;
    }>(cookie, "profile/exportData");

    expect(data.account?.id).toBe(id);
    expect(data.studySessions.length).toBeGreaterThan(0);
    expect(data.reviewLog.length).toBeGreaterThan(0);
    for (const state of data.wordStates) {
      expect(data.words[state.wordId]).toBeTruthy();
    }
    expect(data.signIns.sessions.length).toBeGreaterThan(0);
    const text = JSON.stringify(data);
    expect(text).not.toMatch(/"token"|"password"|accessToken|refreshToken/u);
  });

  it("is only for the signed-in learner", async () => {
    expect(await statusOf("", "profile/exportData")).toBe(401);
  });
});
