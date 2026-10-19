import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { signUp } from "./accounts";

// AI-drafted example sentences (M9): the admin queue, accepting an edited
// draft into an approved example, and dismissing one.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";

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

interface Drafts {
  items: { wordId: number; draft: { ru: string; en: string } | null }[];
  total: number;
}

const ids: number[] = [];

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

  const run = await env.DB.prepare(
    "insert into ai_run (kind, model, status, scope, word_ids) values ('enrich', 'test', 'complete', '{}', '[]') returning id"
  ).first<{ id: number }>();
  for (const [slug, lemma, bare] of [
    ["chernika", "черни́ка", "черника"],
    ["golubika", "голуби́ка", "голубика"],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- test setup, in order
    const word = await env.DB.prepare(
      "insert into word (slug, lemma, bare, translit, pos, frequency_rank, review, source_id, forms_source_id) values (?, ?, ?, ?, 'noun', 900, 'approved', 'enwiktionary', 'enwiktionary') returning id"
    )
      .bind(slug, lemma, bare, slug)
      .first<{ id: number }>();
    ids.push(word?.id ?? 0);
    // oxlint-disable-next-line no-await-in-loop -- test setup, in order
    await env.DB.prepare(
      "insert into word_enrichment (run_id, word_id, glosses, hidden_sentence_ids, draft_sentence) values (?, ?, '{}', '[]', ?)"
    )
      .bind(
        run?.id,
        word?.id,
        JSON.stringify({ en: "I love berries.", ru: `Я люблю ${bare}.` })
      )
      .run();
  }
});

describe("draft sentences", () => {
  it("is admin only", async () => {
    const response = await post(
      "/rpc/admin/drafts/list",
      { page: 0, pageSize: 10 },
      learner
    );
    expect(response.status).toBe(403);
  });

  it("queues drafts, accepts an edited one and dismisses another", async () => {
    const before = await call<Drafts>(admin, "admin/drafts/list", {});
    const queued = before.items.map((item) => item.wordId);
    expect(queued).toEqual(expect.arrayContaining(ids));

    const [blueberry, bilberry] = ids;
    await call(admin, "admin/drafts/accept", {
      en: "I love blueberries.",
      ru: "Я люблю́ черни́ку.",
      wordId: blueberry,
    });
    await call(admin, "admin/drafts/dismiss", { wordId: bilberry });

    const after = await call<Drafts>(admin, "admin/drafts/list", {});
    expect(after.items.map((item) => item.wordId)).not.toContain(blueberry);
    expect(after.items.map((item) => item.wordId)).not.toContain(bilberry);

    const word = await call<{ examples: { ru: string; en: string }[] }>(
      learner,
      "words/get",
      { slug: "chernika" }
    );
    expect(word.examples).toContainEqual(
      expect.objectContaining({
        en: "I love blueberries.",
        ru: "Я люблю́ черни́ку.",
      })
    );
    const dismissed = await call<{ examples: unknown[] }>(
      learner,
      "words/get",
      {
        slug: "golubika",
      }
    );
    expect(dismissed.examples).toHaveLength(0);
  });

  it("refuses to handle a draft twice", async () => {
    const response = await post(
      "/rpc/admin/drafts/dismiss",
      { wordId: ids[0] },
      admin
    );
    expect(response.status).toBe(409);
  });
});
