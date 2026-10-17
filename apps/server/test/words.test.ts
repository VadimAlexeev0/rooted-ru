import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { signUp } from "./accounts";

// The learner's Words tab (M7): stage marks on search results, saved words
// and pulling an Explore set into study.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";
const TIME_ZONE = "Europe/London";

interface Marked {
  id: number;
  slug: string;
  stage: string;
  saved: boolean;
  queued: boolean;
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

async function call<T>(cookie: string, path: string, json: unknown = {}) {
  const { body, status } = await rpc(cookie, path, json);
  expect(status, JSON.stringify(body)).toBe(200);
  return body as T;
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

beforeAll(async () => {
  const statements = buildSeedSql(fixtureContent(), credits, {
    approve: true,
    run: "test",
  });
  await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));
});

describe("common words", () => {
  it("lists approved words in frequency order without sign-in, minus mat", async () => {
    const all = await call<{ lemma: string; rank: number }[]>(
      "",
      "words/common"
    );
    expect(all.map((row) => row.rank)).toEqual(all.map((_, i) => i + 1));
    const order = await env.DB.prepare(
      "select lemma from word where review = 'approved' order by frequency_rank, id"
    ).all<{ lemma: string }>();
    expect(all.map((row) => row.lemma)).toEqual(
      order.results.map((row) => row.lemma)
    );

    // A word the AI marks as mat stays off the public list, and so does a
    // word that isn't approved.
    const [first, second] = all;
    await env.DB.prepare("update word set review = 'pending' where lemma = ?")
      .bind(first?.lemma)
      .run();
    await env.DB.prepare(
      "insert into ai_run (kind, status, model, scope, word_ids) values ('enrich', 'complete', 'test', '{}', '[]')"
    ).run();
    await env.DB.prepare(
      "insert into word_enrichment (run_id, word_id, glosses, hidden_sentence_ids, register) select (select max(id) from ai_run), id, '{}', '[]', 'mat' from word where lemma = ?"
    )
      .bind(second?.lemma)
      .run();
    const shown = await call<{ lemma: string }[]>("", "words/common", {
      limit: 2,
    });
    expect(shown.map((row) => row.lemma)).not.toContain(first?.lemma);
    expect(shown.map((row) => row.lemma)).not.toContain(second?.lemma);
    await env.DB.prepare("update word set review = 'approved' where lemma = ?")
      .bind(first?.lemma)
      .run();
    await env.DB.prepare(
      "delete from word_enrichment where register = 'mat'"
    ).run();
  });
});

describe("search", () => {
  it("marks each result with the learner's stage and bookmarks", async () => {
    const cookie = await newLearner();
    const results = await call<Marked[]>(cookie, "words/search", {
      query: "kniga",
    });
    expect(results[0]).toMatchObject({
      queued: false,
      saved: false,
      slug: "kniga",
      stage: "new",
    });
  });
});

describe("saved words", () => {
  it("save, list and remove a word", async () => {
    const cookie = await newLearner();
    const id = await wordId("kniga");
    await call(cookie, "words/save", { saved: true, wordId: id });
    await call(cookie, "words/save", { saved: true, wordId: id });

    const saved = await call<Marked[]>(cookie, "words/saved", {});
    expect(saved.map((w) => w.slug)).toEqual(["kniga"]);
    expect(saved[0]?.saved).toBe(true);

    const progress = await call<{ saved: boolean }>(cookie, "study/word", {
      wordId: id,
    });
    expect(progress.saved).toBe(true);

    await call(cookie, "words/save", { saved: false, wordId: id });
    expect(await call<Marked[]>(cookie, "words/saved", {})).toEqual([]);
  });

  it("keep one learner's saved words from another", async () => {
    const one = await newLearner();
    const two = await newLearner();
    await call(one, "words/save", {
      saved: true,
      wordId: await wordId("vykhod"),
    });
    expect(await call<Marked[]>(two, "words/saved", {})).toEqual([]);
  });

  it("refuse a word learners can't see", async () => {
    const cookie = await newLearner();
    const held = await wordId("moskva");
    const { status } = await rpc(cookie, "words/save", {
      saved: true,
      wordId: held,
    });
    expect(status).toBe(404);
  });
});

describe("explore sets", () => {
  it("queue a set's new words, in order, ahead of level picks", async () => {
    const cookie = await newLearner();
    const set = await call<{ words: Marked[] }>(cookie, "collections/get", {
      slug: "books",
    });
    expect(set.words.every((w) => w.stage === "new")).toBe(true);
    const order = set.words.map((w) => w.id);

    const first = await call<{ queued: number }>(cookie, "collections/study", {
      slug: "books",
    });
    expect(first.queued).toBe(order.length);
    const again = await call<{ queued: number }>(cookie, "collections/study", {
      slug: "books",
    });
    expect(again.queued).toBe(0);

    const queuedSet = await call<{ words: Marked[] }>(
      cookie,
      "collections/get",
      { slug: "books" }
    );
    expect(queuedSet.words.every((w) => w.queued)).toBe(true);

    const session = await call<{
      cards: { prompt: string; wordId: number }[];
    }>(cookie, "study/start", {
      sessionId: crypto.randomUUID(),
      timeZone: TIME_ZONE,
    });
    const intros = session.cards
      .filter((card) => card.prompt === "intro")
      .map((card) => card.wordId);
    expect(intros.slice(0, order.length)).toEqual(order);
  });

  it("404 for an unknown set", async () => {
    const cookie = await newLearner();
    const { status } = await rpc(cookie, "collections/study", {
      slug: "nope",
    });
    expect(status).toBe(404);
  });
});
