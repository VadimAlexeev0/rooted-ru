import {
  collectBatch,
  createRun,
  enrichBatch,
  submitBatch,
} from "@rooted-ru/api/ai/enrich";
import type { BatchOutcome, Batches, Chat } from "@rooted-ru/api/ai/model";
import { createDb } from "@rooted-ru/db";
import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { signUp } from "./accounts";

// The admin AI pipeline (M9) against a local D1, with a fake model: the
// estimate, applying output to learner queries, flags, and undo.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";
const SCOPE = { fromRank: 1, onlyNew: false, toRank: 5000 };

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

async function sentenceIds(slug: string): Promise<number[]> {
  const rows = await env.DB.prepare(
    "select sentence_id as id from sentence_word where word_id = ? order by sentence_id"
  )
    .bind(await wordId(slug))
    .all<{ id: number }>();
  return rows.results.map((row) => row.id);
}

/** A model that answers with `words`, and records what it was asked. */
function fakeChat(words: unknown[], asked: string[] = []): Chat {
  return (system, user) => {
    asked.push(user);
    expect(system).toContain("json");
    return Promise.resolve({
      content: JSON.stringify({ words }),
      costUsd: 0.001,
      usage: { inputTokens: 1000, outputTokens: 400 },
    });
  };
}

/** A model whose answer was cut off mid-JSON. */
const brokenChat: Chat = () =>
  Promise.resolve({
    content: '{"words": [',
    costUsd: 0,
    usage: { inputTokens: 10, outputTokens: 5 },
  });

interface WordDetail {
  senses: { gloss: string; rank: string | null; short: string | null }[];
  examples: { id: number; ru: string }[];
  enrichment: {
    cefr: string | null;
    collocations: { ru: string; en: string }[];
    confusables: { note: string; word: { slug: string } }[];
    emoji: string | null;
  } | null;
  usageNote: string | null;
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

describe("AI pipeline", () => {
  it("is for admins only", async () => {
    const { status } = await rpc(learner, "admin/ai/estimate", SCOPE);
    expect(status).toBe(403);
  });

  it("estimates a run before it starts", async () => {
    const estimate = await call<{
      words: number;
      estimateUsd: number;
      configured: boolean;
      basis: string;
    }>(admin, "admin/ai/estimate", SCOPE);
    // Every fixture word but none rejected; the stage has no model key.
    expect(estimate.words).toBe(8);
    expect(estimate.estimateUsd).toBeGreaterThan(0);
    expect(estimate.estimateUsd).toBeLessThan(0.05);
    expect(estimate).toMatchObject({ basis: "default", configured: false });

    const narrow = await call<{ words: number }>(admin, "admin/ai/estimate", {
      ...SCOPE,
      toRank: 150,
    });
    expect(narrow.words).toBe(2);
  });

  it("won't start without a model key", async () => {
    const { status } = await rpc(admin, "admin/ai/runs/start", SCOPE);
    expect(status).toBe(412);
  });

  it("applies output, flags errors and undoes it", async () => {
    const db = createDb(env);
    const kniga = await wordId("kniga");
    const vykhod = await wordId("vykhod");
    const zamok = await wordId("zamok");
    const [knigaSentence] = await sentenceIds("kniga");
    const [vykhodSentence] = await sentenceIds("vykhod");

    const run = await createRun(db, {
      model: "fake",
      scope: SCOPE,
      startedBy: adminId,
    });
    const asked: string[] = [];
    const result = await enrichBatch(
      db,
      fakeChat(
        [
          {
            card_sentence: knigaSentence,
            cefr: "A1",
            collocations: [{ en: "to read a book", ru: "чита́ть кни́гу" }],
            confusables: [
              { lemma: "вы́ход", note: "Not alike, but in the fixtures." },
              { lemma: "тетра́дь", note: "Not in the dictionary here." },
            ],
            emoji: "📕",
            glosses: [
              { gloss: "a book", n: 0, rank: "core" },
              { gloss: "not a sense", n: 7, rank: "core" },
            ],
            id: kniga,
            themes: ["education"],
            usage_note: "Used for any bound book. A notebook is тетра́дь.",
          },
          {
            card_sentence: 999_999,
            flags: [{ kind: "mood", note: "not a kind" }],
            hide_sentences: [vykhodSentence],
            id: vykhod,
          },
          {
            flags: [
              { kind: "homograph", note: "Spelled like за́мок (castle)." },
            ],
            id: zamok,
          },
          { glosses: { "0": "stray" }, id: 123_456 },
        ],
        asked
      ),
      run.id,
      [kniga, vykhod, zamok]
    );
    expect(result).toMatchObject({ applied: 3, failed: 0 });
    // Confusables resolve to dictionary words; unknown ones are dropped.
    const stored = await env.DB.prepare(
      "select cefr, collocations, confusables, emoji, sense_ranks, themes from word_enrichment where word_id = ?"
    )
      .bind(kniga)
      .first<Record<string, string>>();
    expect(stored).toMatchObject({ cefr: "A1", emoji: "📕" });
    expect(JSON.parse(stored?.confusables ?? "")).toEqual([
      { note: "Not alike, but in the fixtures.", wordId: vykhod },
    ]);
    expect(JSON.parse(stored?.sense_ranks ?? "")).toEqual({ "0": "core" });
    expect(JSON.parse(stored?.themes ?? "")).toEqual(["education"]);
    expect(asked[0]).toContain("кни́га");

    // Learners: the short gloss, the usage note, the hidden sentence.
    const detail = await call<WordDetail>(learner, "words/get", {
      slug: "kniga",
    });
    expect(detail.senses[0]).toMatchObject({
      gloss: "book",
      rank: "core",
      short: "a book",
    });
    expect(detail.usageNote).toContain("тетра́дь");
    expect(detail.enrichment).toMatchObject({
      cefr: "A1",
      collocations: [{ en: "to read a book", ru: "чита́ть кни́гу" }],
      confusables: [
        { note: "Not alike, but in the fixtures.", word: { slug: "vykhod" } },
      ],
      emoji: "📕",
    });
    expect(detail.examples[0]?.id).toBe(knigaSentence);
    const exit = await call<WordDetail>(learner, "words/get", {
      slug: "vykhod",
    });
    expect(exit.examples).toEqual([]);
    const found = await call<{ slug: string; gloss: string }[]>(
      learner,
      "words/search",
      { query: "kniga" }
    );
    expect(found.find((w) => w.slug === "kniga")?.gloss).toBe("a book");

    // Admin: run totals, the flag queue and the word's AI history.
    const runRow = await call<{ applied: number; inputTokens: number }>(
      admin,
      "admin/ai/runs/get",
      { id: run.id }
    );
    expect(runRow).toMatchObject({ applied: 3, inputTokens: 1000 });
    const flags = await call<{ rows: { kind: string; slug: string }[] }>(
      admin,
      "admin/ai/flags/list",
      {}
    );
    expect(flags.rows.map((f) => [f.kind, f.slug])).toEqual([
      ["homograph", "zamok"],
    ]);
    const adminWord = await call<{ ai: { current: boolean }[] }>(
      admin,
      "admin/words/get",
      { id: kniga }
    );
    expect(adminWord.ai).toHaveLength(1);

    // A second run replaces kniga's gloss; undoing the word goes back to the
    // first run, undoing the first run goes back to the seed.
    await call(admin, "admin/ai/runs/cancel", { id: run.id });
    const second = await createRun(db, {
      model: "fake",
      scope: SCOPE,
      startedBy: adminId,
    });
    await enrichBatch(
      db,
      fakeChat([{ glosses: { "0": "volume" }, id: kniga }]),
      second.id,
      [kniga]
    );
    const glossNow = async () => {
      const now = await call<WordDetail>(learner, "words/get", {
        slug: "kniga",
      });
      return now.senses[0]?.short;
    };
    expect(await glossNow()).toBe("volume");
    await call(admin, "admin/ai/undoWord", { wordId: kniga });
    expect(await glossNow()).toBe("a book");

    await call(admin, "admin/ai/runs/undo", { id: run.id });
    expect(await glossNow()).toBeNull();
    const after = await call<WordDetail>(learner, "words/get", {
      slug: "vykhod",
    });
    expect(after.examples).toHaveLength(1);
    // Undone: the word reads as the seed wrote it.
    const seedOnly = await call<WordDetail>(learner, "words/get", {
      slug: "kniga",
    });
    expect(seedOnly.enrichment).toBeNull();
    expect(seedOnly.senses[0]?.rank).toBeNull();
    const open = await call<{ rows: unknown[] }>(
      admin,
      "admin/ai/flags/list",
      {}
    );
    expect(open.rows).toEqual([]);
  });

  it("counts words the model skipped as failed", async () => {
    const db = createDb(env);
    await env.DB.prepare(
      "update ai_run set status = 'cancelled' where status = 'running'"
    ).run();
    const run = await createRun(db, {
      model: "fake",
      scope: SCOPE,
      startedBy: adminId,
    });
    const result = await enrichBatch(db, brokenChat, run.id, [
      await wordId("kniga"),
    ]);
    expect(result).toMatchObject({ applied: 0, failed: 1 });
  });

  it("stores every batch result before applying it, retries failures and replays", async () => {
    const db = createDb(env);
    await env.DB.prepare(
      "update ai_run set status = 'cancelled' where status = 'running'"
    ).run();
    const kniga = await wordId("kniga");
    const vykhod = await wordId("vykhod");
    const zamok = await wordId("zamok");
    const run = await createRun(db, {
      model: "fake",
      scope: SCOPE,
      startedBy: adminId,
    });
    const usage = { inputTokens: 1000, outputTokens: 400 };
    // One answer, one batch error, one refusal, and a cut-off answer for
    // two words, which the direct path should split.
    const outcomes: BatchOutcome[] = [
      {
        content: JSON.stringify({
          words: [{ glosses: [{ gloss: "tome", n: 0 }], id: kniga }],
        }),
        costUsd: 0.0005,
        stopReason: "end_turn",
        usage,
      },
      { failed: "errored: overloaded_error Overloaded" },
      {
        content: "",
        costUsd: 0.0001,
        refused: "general_harms",
        stopReason: "refusal",
        usage,
      },
      {
        content: '{"words": [',
        costUsd: 0.002,
        stopReason: "max_tokens",
        truncated: true,
        usage,
      },
    ];
    const sent: { id: string; user: string }[] = [];
    const batches: Batches = {
      cancel: () => Promise.resolve(),
      ended: () => Promise.resolve(true),
      results: () =>
        Promise.resolve(
          new Map(outcomes.map((outcome, index) => [String(index), outcome]))
        ),
      submit: (requests) => {
        sent.push(...requests);
        return Promise.resolve("msgbatch_test");
      },
    };
    const wordBatches = [[kniga], [vykhod], [zamok], [kniga, zamok]];

    // Submitting twice (a retried step) sends one batch.
    expect(await submitBatch(db, batches, run.id, wordBatches, 0)).toBe(
      "msgbatch_test"
    );
    await submitBatch(db, batches, run.id, wordBatches, 0);
    expect(sent.map((request) => request.id)).toEqual(["0", "1", "2", "3"]);
    expect(sent[0]?.user).toContain("кни́га");

    const retry = await collectBatch(
      db,
      batches,
      run.id,
      "msgbatch_test",
      wordBatches,
      0
    );
    expect(retry).toEqual([1, 3]);

    // Every result is stored, failures included, once each.
    await collectBatch(db, batches, run.id, "msgbatch_test", wordBatches, 0);
    const stored = await env.DB.prepare(
      "select custom_id, status, error, stop_reason, length(request) > 0 as asked from ai_response where run_id = ? order by custom_id"
    )
      .bind(run.id)
      .all<Record<string, string | number>>();
    expect(stored.results).toEqual([
      {
        asked: 1,
        custom_id: "0",
        error: null,
        status: "succeeded",
        stop_reason: "end_turn",
      },
      {
        asked: 1,
        custom_id: "1",
        error: "errored: overloaded_error Overloaded",
        status: "failed",
        stop_reason: null,
      },
      {
        asked: 1,
        custom_id: "2",
        error: "general_harms",
        status: "refused",
        stop_reason: "refusal",
      },
      {
        asked: 1,
        custom_id: "3",
        error: null,
        status: "truncated",
        stop_reason: "max_tokens",
      },
    ]);
    const gloss = () =>
      env.DB.prepare(
        "select json_extract(glosses, '$.\"0\"') as gloss from word_enrichment where run_id = ? and word_id = ?"
      )
        .bind(run.id, kniga)
        .first<{ gloss: string }>();
    expect(await gloss()).toEqual({ gloss: "tome" });
    const flag = await env.DB.prepare(
      "select kind from word_flag where run_id = ? and word_id = ?"
    )
      .bind(run.id, zamok)
      .first<{ kind: string }>();
    expect(flag).toEqual({ kind: "refused" });

    // Lost applied output comes back from the stored responses, free.
    await env.DB.prepare("delete from word_enrichment where run_id = ?")
      .bind(run.id)
      .run();
    expect(await gloss()).toBeNull();
    await env.DB.prepare("update ai_run set status = 'complete' where id = ?")
      .bind(run.id)
      .run();
    const replayed = await call<{ applied: number; responses: number }>(
      admin,
      "admin/ai/runs/replay",
      { id: run.id }
    );
    expect(replayed).toEqual({ applied: 1, responses: 3 });
    expect(await gloss()).toEqual({ gloss: "tome" });
  });

  it("splits a refused batch and flags the word Claude declines", async () => {
    const db = createDb(env);
    await env.DB.prepare(
      "update ai_run set status = 'cancelled' where status = 'running'"
    ).run();
    const kniga = await wordId("kniga");
    const zamok = await wordId("zamok");
    const run = await createRun(db, {
      model: "fake",
      scope: SCOPE,
      startedBy: adminId,
    });
    // Declines any request that includes за́мок; answers the rest.
    const asked: number[] = [];
    const picky: Chat = (_system, user) => {
      const ids = (JSON.parse(user) as { words: { id: number }[] }).words.map(
        (w) => w.id
      );
      asked.push(ids.length);
      if (ids.includes(zamok)) {
        return Promise.resolve({
          content: "",
          costUsd: 0.0001,
          refused: "general_harms",
          usage: { inputTokens: 100, outputTokens: 0 },
        });
      }
      return Promise.resolve({
        content: JSON.stringify({
          words: ids.map((id) => ({
            glosses: [{ gloss: "a book", n: 0 }],
            id,
          })),
        }),
        costUsd: 0.001,
        usage: { inputTokens: 1000, outputTokens: 400 },
      });
    };
    const result = await enrichBatch(db, picky, run.id, [kniga, zamok]);
    expect(result).toMatchObject({ applied: 1, failed: 1, refused: 1 });
    expect(asked).toEqual([2, 1, 1]);
    const flag = await env.DB.prepare(
      "select kind, note from word_flag where run_id = ? and word_id = ?"
    )
      .bind(run.id, zamok)
      .first<{ kind: string; note: string }>();
    expect(flag).toMatchObject({ kind: "refused" });
    expect(flag?.note).toContain("general_harms");
  });

  it("lists flags worst kind first, most common word first, by kind", async () => {
    await env.DB.prepare("delete from word_flag").run();
    const kniga = await wordId("kniga");
    const zamok = await wordId("zamok");
    const insert = env.DB.prepare(
      "insert into word_flag (word_id, kind, note) values (?, ?, 'test')"
    );
    await env.DB.batch([
      insert.bind(kniga, "sense"),
      insert.bind(zamok, "stress"),
      insert.bind(kniga, "stress"),
    ]);
    const ranks = await env.DB.prepare(
      "select id from word where id in (?, ?) order by frequency_rank is null, frequency_rank"
    )
      .bind(kniga, zamok)
      .all<{ id: number }>();
    const commoner = ranks.results[0]?.id;

    interface Listed {
      kinds: { kind: string; total: number }[];
      rows: { kind: string; wordId: number }[];
      total: number;
    }
    const all = await call<Listed>(admin, "admin/ai/flags/list", {});
    expect(all.rows.map((row) => row.kind)).toEqual([
      "stress",
      "stress",
      "sense",
    ]);
    expect(all.rows[0]?.wordId).toBe(commoner);
    expect(all.kinds).toEqual(
      expect.arrayContaining([
        { kind: "sense", total: 1 },
        { kind: "stress", total: 2 },
      ])
    );

    const senses = await call<Listed>(admin, "admin/ai/flags/list", {
      kind: "sense",
    });
    expect(senses.total).toBe(1);
    expect(senses.rows).toMatchObject([{ kind: "sense", wordId: kniga }]);
  });
});
