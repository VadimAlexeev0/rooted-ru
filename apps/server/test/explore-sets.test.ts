import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { signUp } from "./accounts";

// Explore sets built from the AI's themes (M9): the admin build, review of
// new sets, editors' changes surviving a rebuild, and the level filter.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";
const WORDS = 16;

let admin = "";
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

interface Built {
  created: string[];
  updated: string[];
  kept: string[];
}

interface SetDetail {
  words: { slug: string; cefr: string | null; queued: boolean }[];
}

beforeAll(async () => {
  admin = await signIn();
  learner = await signIn();
  const me = await call<{ id: string }>(admin, "me");
  await env.DB.prepare(
    "update user set role = 'admin', two_factor_enabled = 1 where id = ?"
  )
    .bind(me.id)
    .run();

  const statements = buildSeedSql(fixtureContent(), credits, {
    approve: true,
    run: "test",
  });
  await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));

  // Sixteen approved words tagged "weather" by the AI: enough for a set.
  const run = await env.DB.prepare(
    "insert into ai_run (kind, model, status, scope, word_ids) values ('enrich', 'test', 'complete', '{}', '[]') returning id"
  ).first<{ id: number }>();
  for (let i = 0; i < WORDS; i += 1) {
    // oxlint-disable-next-line no-await-in-loop -- test setup, in order
    const word = await env.DB.prepare(
      "insert into word (slug, lemma, bare, translit, pos, frequency_rank, review, source_id, forms_source_id) values (?, ?, ?, ?, 'noun', ?, 'approved', 'enwiktionary', 'enwiktionary') returning id"
    )
      .bind(`pogoda-${i}`, `пого́да${i}`, `погода${i}`, `pogoda${i}`, 100 + i)
      .first<{ id: number }>();
    // oxlint-disable-next-line no-await-in-loop -- test setup, in order
    await env.DB.prepare(
      "insert into word_enrichment (run_id, word_id, glosses, hidden_sentence_ids, themes, cefr) values (?, ?, '{}', '[]', '[\"weather\"]', ?)"
    )
      .bind(run?.id, word?.id, i < 4 ? "A1" : "B1")
      .run();
  }
});

describe("explore sets from AI themes", () => {
  it("is admin only", async () => {
    const response = await post(
      "/rpc/admin/collections/buildFromAi",
      {},
      learner
    );
    expect(response.status).toBe(403);
  });

  it("builds a pending set, then learners see it once approved", async () => {
    const built = await call<Built>(admin, "admin/collections/buildFromAi");
    expect(built.created).toContain("weather");
    expect(built.created).not.toContain("family");

    const hidden = await call<{ slug: string }[]>(learner, "collections/list");
    expect(hidden.map((set) => set.slug)).not.toContain("weather");

    await env.DB.prepare(
      "update collection set review = 'approved' where slug = 'weather'"
    ).run();
    const set = await call<SetDetail>(learner, "collections/get", {
      slug: "weather",
    });
    expect(set.words).toHaveLength(WORDS);
    expect(set.words[0]).toMatchObject({ cefr: "A1", slug: "pogoda-0" });
  });

  it("queues only the chosen levels", async () => {
    const { queued } = await call<{ queued: number }>(
      learner,
      "collections/study",
      { levels: ["A1"], slug: "weather" }
    );
    expect(queued).toBe(4);
  });

  it("rebuilds its own sets but keeps an editor's changes", async () => {
    const again = await call<Built>(admin, "admin/collections/buildFromAi");
    expect(again.updated).toContain("weather");

    await env.DB.prepare(
      "update collection set edited_at = ? where slug = 'weather'"
    )
      .bind(Date.now() + 60_000)
      .run();
    const kept = await call<Built>(admin, "admin/collections/buildFromAi");
    expect(kept.kept).toContain("weather");
  });
});
