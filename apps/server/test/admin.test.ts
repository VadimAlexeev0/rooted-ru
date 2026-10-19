import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

import { signUp } from "./accounts";

// Admin procedures (M8) against a local D1: role checks, the content editor,
// review, curated sets and the learners view.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";

let admin = "";
let learner = "";
let learnerId = "";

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

async function statusOf(cookie: string, path: string, json: unknown = {}) {
  const response = await rpc(cookie, path, json);
  return response.status;
}

async function call<T>(cookie: string, path: string, json: unknown = {}) {
  const { body, status } = await rpc(cookie, path, json);
  expect(status, JSON.stringify(body)).toBe(200);
  return body as T;
}

interface WordList {
  items: { id: number; slug: string; review: string; heldReason: string }[];
  total: number;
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

  admin = await signIn();
  learner = await signIn();
  const me = await call<{ id: string }>(admin, "me");
  await env.DB.prepare(
    "update user set role = 'admin', two_factor_enabled = 1 where id = ?"
  )
    .bind(me.id)
    .run();
  ({ id: learnerId } = await call<{ id: string }>(learner, "me"));
});

describe("admin procedures", () => {
  it("are for admins only", async () => {
    expect(await statusOf(learner, "admin/overview")).toBe(403);
    expect(await statusOf("", "admin/overview")).toBe(401);
    expect(await call(admin, "me")).toMatchObject({ isAdmin: true });
  });

  it("follow the role in the database, not the session cache", async () => {
    const { id } = await call<{ id: string }>(admin, "me");
    const setRole = (role: string) =>
      env.DB.prepare("update user set role = ? where id = ?")
        .bind(role, id)
        .run();
    await setRole("user");
    // The same cookie, whose cached copy still says admin.
    expect(await statusOf(admin, "admin/overview")).toBe(403);
    await setRole("admin");
    expect(await statusOf(admin, "admin/overview")).toBe(200);
  });

  it("need two-factor sign-in turned on", async () => {
    const { id } = await call<{ id: string }>(admin, "me");
    const setTwoFactor = (on: boolean) =>
      env.DB.prepare("update user set two_factor_enabled = ? where id = ?")
        .bind(on ? 1 : 0, id)
        .run();
    await setTwoFactor(false);
    expect(await statusOf(admin, "admin/overview")).toBe(403);
    await setTwoFactor(true);
    expect(await statusOf(admin, "admin/overview")).toBe(200);
  });

  it("count review queues and learners", async () => {
    const overview = await call<{
      words: { approved: number; held: number };
      learners: { total: number };
    }>(admin, "admin/overview");
    expect(overview.words.approved).toBeGreaterThan(5);
    expect(overview.learners.total).toBeGreaterThanOrEqual(2);
  });

  it("list and search words in every review state", async () => {
    const all = await call<WordList>(admin, "admin/words/list", {
      pageSize: 3,
    });
    expect(all.items).toHaveLength(3);
    expect(all.total).toBeGreaterThan(3);

    const found = await call<WordList>(admin, "admin/words/list", {
      query: "книгу",
    });
    expect(found.items.map((w) => w.slug)).toEqual(["kniga"]);

    const held = await call<WordList>(admin, "admin/words/list", {
      held: true,
    });
    expect(held.items.map((w) => w.slug)).toEqual(["moskva"]);
  });

  it("approve a held word so learners see it", async () => {
    const id = await wordId("moskva");
    expect(await statusOf(learner, "words/get", { slug: "moskva" })).toBe(404);
    await call(admin, "admin/review", {
      ids: [id],
      review: "approved",
      target: "word",
    });
    expect(await statusOf(learner, "words/get", { slug: "moskva" })).toBe(200);

    await call(admin, "admin/review", {
      ids: [id],
      review: "rejected",
      target: "word",
    });
    expect(await statusOf(learner, "words/get", { slug: "moskva" })).toBe(404);
  });

  it("edit senses, keep ids, and rebuild search", async () => {
    const id = await wordId("kniga");
    const before = await call<{ senses: { id: number; gloss: string }[] }>(
      admin,
      "admin/words/get",
      { id }
    );
    const [book] = before.senses;
    await call(admin, "admin/words/setSenses", {
      senses: [
        { gloss: "volume", labels: ["literary"] },
        { gloss: "book", id: book?.id, labels: [] },
      ],
      wordId: id,
    });
    const after = await call<{
      editedAt: string | null;
      senses: { id: number; gloss: string; labels: string[] }[];
    }>(admin, "admin/words/get", { id });
    expect(after.senses.map((s) => s.gloss)).toEqual(["volume", "book"]);
    expect(after.senses[1]?.id).toBe(book?.id);
    expect(after.editedAt).not.toBeNull();

    const search = await call<{ slug: string }[]>(learner, "words/search", {
      query: "volume",
    });
    expect(search.map((w) => w.slug)).toContain("kniga");

    const bad = await rpc(admin, "admin/words/setSenses", {
      senses: [{ gloss: "x", id: 999_999, labels: [] }],
      wordId: id,
    });
    expect(bad.status).toBe(400);
  });

  it("move the AI's short glosses with their senses", async () => {
    const id = await wordId("kniga");
    const before = await call<{ senses: { id: number; gloss: string }[] }>(
      admin,
      "admin/words/get",
      { id }
    );
    const [first, second] = before.senses;
    await env.DB.prepare(
      "insert into ai_run (kind, status, model, scope, word_ids) values ('enrich', 'complete', 'test', '{}', '[]')"
    ).run();
    await env.DB.prepare(
      `insert into word_enrichment (run_id, word_id, glosses, sense_ranks, hidden_sentence_ids) values ((select max(id) from ai_run), ?, '{"0":"short one","1":"short two"}', '{"0":"rare","1":"core"}', '[]')`
    )
      .bind(id)
      .run();
    // Swap the two senses and rewrite the one that was first.
    await call(admin, "admin/words/setSenses", {
      senses: [
        { gloss: second?.gloss ?? "", id: second?.id, labels: [] },
        { gloss: "a rewritten meaning", id: first?.id, labels: [] },
      ],
      wordId: id,
    });
    const row = await env.DB.prepare(
      "select glosses, sense_ranks as ranks from word_enrichment where word_id = ? and current = 1"
    )
      .bind(id)
      .first<{ glosses: string; ranks: string }>();
    expect(JSON.parse(row?.glosses ?? "")).toEqual({ "0": "short two" });
    expect(JSON.parse(row?.ranks ?? "")).toEqual({ "0": "core", "1": "rare" });
  });

  it("edit a lemma and find it by the new spelling", async () => {
    const id = await wordId("vykhod");
    await call(admin, "admin/words/update", {
      id,
      patch: { lemma: "вы́ходъ" },
    });
    const found = await call<WordList>(admin, "admin/words/list", {
      query: "выходъ",
    });
    expect(found.items.map((w) => w.id)).toEqual([id]);
    await call(admin, "admin/words/update", { id, patch: { lemma: "вы́ход" } });
  });

  it("create, fill and order a curated set", async () => {
    const created = await call<{ id: number }>(
      admin,
      "admin/collections/create",
      { kind: "situation", slug: "at-the-station", title: "At the station" }
    );
    const ids = [await wordId("vykhod"), await wordId("khodit")];
    await call(admin, "admin/collections/setWords", {
      id: created.id,
      wordIds: ids,
    });
    const set = await call<{ review: string; words: { id: number }[] }>(
      admin,
      "admin/collections/get",
      { id: created.id }
    );
    expect(set.review).toBe("pending");
    expect(set.words.map((w) => w.id)).toEqual(ids);

    // Pending sets stay hidden from learners until approved.
    const hidden = await call<{ slug: string }[]>(learner, "collections/list");
    expect(hidden.map((c) => c.slug)).not.toContain("at-the-station");
    await call(admin, "admin/review", {
      ids: [created.id],
      review: "approved",
      target: "collection",
    });

    const list = await call<{ id: number }[]>(admin, "admin/collections/list");
    await call(admin, "admin/collections/reorder", {
      ids: [
        created.id,
        ...list.map((c) => c.id).filter((i) => i !== created.id),
      ],
    });
    const visible = await call<{ slug: string }[]>(learner, "collections/list");
    expect(visible[0]?.slug).toBe("at-the-station");

    const taken = await rpc(admin, "admin/collections/create", {
      kind: "theme",
      slug: "at-the-station",
      title: "Again",
    });
    expect(taken.status).toBe(409);
  });

  it("show learners and their progress", async () => {
    const list = await call<{ items: { id: string }[]; total: number }>(
      admin,
      "admin/learners/list",
      {}
    );
    expect(list.items.map((l) => l.id)).toContain(learnerId);

    const detail = await call<{
      wordsStudied: number;
      stages: Record<string, number>;
      user: { id: string };
    }>(admin, "admin/learners/get", { userId: learnerId });
    expect(detail.user.id).toBe(learnerId);
    expect(detail.wordsStudied).toBe(0);
  });

  it("queue learner reports and close them", async () => {
    const kniga = await wordId("kniga");
    const first = await call<{ id: number }>(learner, "words/report", {
      note: "Stress looks off",
      reason: "stress",
      wordId: kniga,
    });
    // A second report on the same open word updates the first.
    const again = await call<{ id: number }>(learner, "words/report", {
      reason: "meaning",
      wordId: kniga,
    });
    expect(again.id).toBe(first.id);
    expect(await statusOf(learner, "admin/reports/list")).toBe(403);

    const open = await call<{
      rows: { id: number; reason: string; slug: string; note: string | null }[];
      total: number;
    }>(admin, "admin/reports/list", {});
    expect(open.rows).toContainEqual(
      expect.objectContaining({
        id: first.id,
        note: null,
        reason: "meaning",
        slug: "kniga",
      })
    );
    const overview = await call<{ openReports: number }>(
      admin,
      "admin/overview"
    );
    expect(overview.openReports).toBeGreaterThanOrEqual(1);

    await call(admin, "admin/reports/resolve", {
      id: first.id,
      status: "fixed",
    });
    const fixed = await call<{ rows: { id: number }[] }>(
      admin,
      "admin/reports/list",
      {
        status: "fixed",
      }
    );
    expect(fixed.rows.map((row) => row.id)).toContain(first.id);
  });

  it("review a root's links together", async () => {
    interface RootPage {
      items: { id: number; root: string; words: { lemma: string }[] }[];
      total: number;
    }
    const approved = await call<RootPage>(admin, "admin/rootLinks/list", {
      review: "approved",
    });
    const family = approved.items.find((item) => item.root === "ход");
    expect(family?.words.length).toBe(2);
    expect(await statusOf(learner, "admin/rootLinks/list", {})).toBe(403);

    const rootId = family?.id ?? 0;
    expect(
      await call(admin, "admin/rootLinks/reviewRoot", {
        from: "approved",
        review: "pending",
        rootId,
      })
    ).toEqual({ changed: 2 });
    const pending = await call<RootPage>(admin, "admin/rootLinks/list", {});
    expect(pending.items.map((item) => item.id)).toContain(rootId);

    await call(admin, "admin/rootLinks/reviewRoot", {
      from: "pending",
      review: "approved",
      rootId,
    });
  });
});
