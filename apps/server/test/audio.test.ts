import { audioBatch, estimateAudio } from "@rooted-ru/api/ai/audio";
import type { Voice } from "@rooted-ru/api/ai/audio";
import { insertRun } from "@rooted-ru/api/ai/enrich";
import { pcmToWav } from "@rooted-ru/api/ai/tts";
import type { Speak } from "@rooted-ru/api/ai/tts";
import { createDb } from "@rooted-ru/db";
import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { audioStore } from "../src/voice";
import { signUp } from "./accounts";

// Word audio (M9) against a local D1 and R2, with a fake voice: what gets
// recorded, how learners get it, and undo. No provider is ever called.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";
const SCOPE = { fromRank: 1, onlyNew: true, toRank: 5000 };
const VOICE: Voice = {
  model: "gemini-3.8-flash-tts",
  provider: "google",
  style: null,
  voice: "Kore",
};

let admin = "";
let adminId = "";
let learner = "";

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

async function signIn(): Promise<string> {
  const response = await signUp();
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((value: string) => value.split(";")[0])
    .join("; ");
}

async function call<T>(cookie: string, path: string, json: unknown = {}) {
  const response = await post(`/rpc/${path}`, json, cookie);
  const body = (await response.json()) as { json: unknown };
  expect(response.status, JSON.stringify(body.json)).toBe(200);
  return body.json as T;
}

async function wordId(slug: string): Promise<number> {
  const row = await env.DB.prepare("select id from word where slug = ?")
    .bind(slug)
    .first<{ id: number }>();
  if (!row) {
    throw new Error(`no word ${slug}`);
  }
  return row.id;
}

/** Half a second of silence per call, and a record of what was read. */
function fakeSpeak(read: string[]): Speak {
  return (text) => {
    read.push(text);
    return Promise.resolve({
      durationMs: 500,
      usage: { inputTokens: 10, outputTokens: 13 },
      wav: pcmToWav(new Uint8Array(24_000)),
    });
  };
}

beforeAll(async () => {
  const statements = buildSeedSql(fixtureContent(), credits, {
    approve: true,
    run: "test",
  });
  await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));
  admin = await signIn();
  learner = await signIn();
  ({ id: adminId } = await call<{ id: string }>(admin, "me"));
  await env.DB.prepare(
    "update user set role = 'admin', two_factor_enabled = 1 where id = ?"
  )
    .bind(adminId)
    .run();
});

describe("word audio", () => {
  it("stays off without a voice", async () => {
    const estimate = await call<{ configured: boolean }>(
      admin,
      "admin/ai/audio/estimate",
      SCOPE
    );
    expect(estimate).toEqual({ configured: false });
    const response = await post("/rpc/admin/ai/audio/start", SCOPE, admin);
    expect(response.status).toBe(412);
  });

  it("estimates headwords and card sentences", async () => {
    const db = createDb(env);
    const estimate = await estimateAudio(db, SCOPE, VOICE);
    // 8 headwords; книга and выход have an approved example each.
    expect(estimate).toMatchObject({ clips: 10, words: 8 });
    expect(estimate.estimateUsd).toBeGreaterThan(0);
    expect(estimate.estimateUsd).toBeLessThan(0.01);
  });

  it("records, serves and undoes clips", async () => {
    const db = createDb(env);
    const store = audioStore(env.AUDIO_BUCKET);
    const kniga = await wordId("kniga");
    const zamok = await wordId("zamok");
    const run = await insertRun(db, {
      estimateUsd: 0.01,
      kind: "audio",
      model: "fake voice",
      scope: SCOPE,
      startedBy: adminId,
      wordIds: [kniga, zamok],
    });
    const read: string[] = [];
    const result = await audioBatch(db, store, fakeSpeak(read), VOICE, run.id, [
      kniga,
      zamok,
    ]);
    expect(result.clips).toBe(3);
    expect(read).toEqual(["кни́га", "Я чита́ю кни́гу.", "за́мок"]);

    // Learners get the keys; the server serves the clips.
    const detail = await call<{
      audio: string | null;
      examples: { audio: string | null }[];
    }>(learner, "words/get", { slug: "kniga" });
    expect(detail.audio).toMatch(/\/w\/\d+\.wav$/u);
    expect(detail.examples[0]?.audio).toMatch(/\/s\/\d+\.wav$/u);
    const clip = await exports.default.fetch(`${BASE}/audio/${detail.audio}`);
    expect(clip.status).toBe(200);
    expect(clip.headers.get("content-type")).toBe("audio/wav");

    // A second pass has nothing left to record.
    const again = await audioBatch(db, store, fakeSpeak(read), VOICE, run.id, [
      kniga,
    ]);
    expect(again.clips).toBe(0);

    // за́мок / замо́к: flagged for a listen.
    const flags = await call<{ rows: { kind: string; slug: string }[] }>(
      admin,
      "admin/ai/flags/list",
      {}
    );
    expect(flags.rows).toEqual([
      expect.objectContaining({ kind: "homograph", slug: "zamok" }),
    ]);

    await env.DB.prepare("update ai_run set status = 'complete' where id = ?")
      .bind(run.id)
      .run();
    await call(admin, "admin/ai/runs/undo", { id: run.id });
    const after = await call<{ audio: string | null }>(learner, "words/get", {
      slug: "kniga",
    });
    expect(after.audio).toBeNull();
    expect(await env.AUDIO_BUCKET.get(detail.audio ?? "")).toBeNull();
  });
});
