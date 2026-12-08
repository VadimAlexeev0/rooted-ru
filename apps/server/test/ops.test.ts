import { deleteAccount } from "@rooted-ru/api/account";
import { listLearners } from "@rooted-ru/api/admin/learners";
import { pruneExpired } from "@rooted-ru/api/ops";
import { createDb } from "@rooted-ru/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { backup } from "../src/backup";
import { newLearnerId } from "./lifecycle/learner";

// Housekeeping (plan step 5): the daily prune, the weekly backup, and the
// rows account deletion has to reach without a foreign key.

const db = () => createDb(env);
const DAY_MS = 86_400_000;

async function countOf(sql: string, ...values: unknown[]) {
  const row = await env.DB.prepare(sql)
    .bind(...values)
    .first<{ n: number | string }>();
  return row?.n ?? 0;
}

describe("the daily prune", () => {
  it("removes expired sign-ins, tokens and old rate-limit windows", async () => {
    const userId = await newLearnerId("prune");
    const now = new Date("2027-05-10T03:00:00Z");
    const past = now.getTime() - DAY_MS * 2;
    const future = now.getTime() + DAY_MS;
    const tag = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        "insert into session (id, token, user_id, expires_at, created_at, updated_at) values (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)"
      ).bind(
        `old-${tag}`,
        `old-${tag}`,
        userId,
        past,
        past,
        past,
        `live-${tag}`,
        `live-${tag}`,
        userId,
        future,
        past,
        past
      ),
      env.DB.prepare(
        "insert into verification (id, identifier, value, expires_at) values (?, ?, ?, ?), (?, ?, ?, ?)"
      ).bind(`old-${tag}`, tag, "x", past, `live-${tag}`, tag, "y", future),
      env.DB.prepare(
        "insert into auth_rate_limit (key, count, window_start) values (?, 1, ?), (?, 1, ?)"
      ).bind(`old-${tag}`, past, `live-${tag}`, now.getTime() - 60_000),
    ]);

    const removed = await pruneExpired(db(), now);
    expect(removed.sessions).toBeGreaterThanOrEqual(1);

    const left = await Promise.all(
      ["session", "verification", "auth_rate_limit"].map((table) => {
        const column = table === "auth_rate_limit" ? "key" : "id";
        return countOf(
          `select sum(${column} = ?) || '/' || sum(${column} = ?) as n from ${table}`,
          `old-${tag}`,
          `live-${tag}`
        );
      })
    );
    // Expired gone, live kept, in each table.
    expect(left).toEqual(["0/1", "0/1", "0/1"]);
  });
});

describe("the weekly backup", () => {
  it("copies learner tables to R2 and drops copies past eight weeks", async () => {
    const userId = await newLearnerId("backup");
    const bucket = env.BACKUP_BUCKET;
    await bucket.put("d1/2027-01-03/user.ndjson.gz", "old");
    const now = new Date("2027-05-09T03:00:00Z");

    const counts = await backup(env.DB, bucket, now);
    expect(counts.user).toBeGreaterThanOrEqual(1);
    expect(counts.word).toBeDefined();

    const object = await bucket.get("d1/2027-05-09/user.ndjson.gz");
    expect(object).not.toBeNull();
    const text = await new Response(
      object?.body.pipeThrough(new DecompressionStream("gzip"))
    ).text();
    const ids = text.split("\n").map((line) => JSON.parse(line).id);
    expect(ids).toContain(userId);

    const manifest = await bucket.get("d1/2027-05-09/manifest.json");
    expect(await manifest?.json()).toMatchObject({ counts });
    expect(await bucket.head("d1/2027-01-03/user.ndjson.gz")).toBeNull();
  });

  it("copies every table that hangs off a learner", async () => {
    // Sign-ins aren't restored: a restored learner signs in again.
    const notCopied = new Set(["session"]);
    const { results: tables } = await env.DB.prepare(
      "select name from sqlite_master where type = 'table' and name not like '\\_%' escape '\\' and name not like 'sqlite%'"
    ).all<{ name: string }>();
    const keys = await env.DB.batch(
      tables.map(({ name }) =>
        env.DB.prepare(`pragma foreign_key_list("${name}")`)
      )
    );
    const learnerTables = tables
      .filter((_, index) =>
        ((keys[index]?.results ?? []) as { table: string }[]).some(
          ({ table }) => ["user", "study_session"].includes(table)
        )
      )
      .map(({ name }) => name);
    const counts = await backup(env.DB, env.BACKUP_BUCKET, new Date());
    const missing = learnerTables.filter(
      (name) => !(notCopied.has(name) || name in counts)
    );
    expect(learnerTables).toContain("two_factor");
    expect(missing).toEqual([]);
  });
});

describe("account deletion", () => {
  it("reaches tokens and Stripe records, and asks analytics to forget", async () => {
    const userId = await newLearnerId("delete");
    const email = `${userId}@example.com`;
    await env.DB.batch([
      env.DB.prepare("update user set email = ? where id = ?").bind(
        email,
        userId
      ),
      env.DB.prepare(
        "insert into verification (id, identifier, value, expires_at) values (?, ?, ?, ?), (?, ?, ?, ?)"
      ).bind(
        `reset-${userId}`,
        "reset-password:token",
        userId,
        Date.now() + DAY_MS,
        `verify-${userId}`,
        email,
        "code",
        Date.now() + DAY_MS
      ),
      env.DB.prepare(
        "insert into subscription (id, plan, reference_id) values (?, 'premium', ?)"
      ).bind(`sub-${userId}`, userId),
    ]);
    const forgotten: string[] = [];

    await deleteAccount(db(), userId, null, {
      forget: (id) => {
        forgotten.push(id);
        return Promise.resolve();
      },
    });

    expect(forgotten).toEqual([userId]);
    expect(
      await countOf(
        "select count(*) as n from verification where id in (?, ?)",
        `reset-${userId}`,
        `verify-${userId}`
      )
    ).toBe(0);
    expect(
      await countOf(
        "select count(*) as n from subscription where reference_id = ?",
        userId
      )
    ).toBe(0);
  });

  it("still deletes when analytics can't be reached", async () => {
    const userId = await newLearnerId("delete");
    await deleteAccount(db(), userId, null, {
      forget: () => Promise.reject(new Error("PostHog is down")),
    });
    expect(
      await countOf("select count(*) as n from user where id = ?", userId)
    ).toBe(0);
  });
});

describe("the learners search", () => {
  it("treats % and _ as letters", async () => {
    const plain = await newLearnerId("search");
    const marked = await newLearnerId("search");
    const tag = crypto.randomUUID().slice(0, 8);
    await env.DB.batch([
      env.DB.prepare("update user set name = ? where id = ?").bind(
        `ab${tag}`,
        plain
      ),
      env.DB.prepare("update user set name = ? where id = ?").bind(
        `a_${tag}`,
        marked
      ),
    ]);
    const found = await listLearners(db(), {
      page: 0,
      pageSize: 10,
      query: `a_${tag}`,
    });
    expect(found.items.map((item) => item.id)).toEqual([marked]);
    const none = await listLearners(db(), {
      page: 0,
      pageSize: 10,
      query: "%",
    });
    expect(none.total).toBe(0);
  });
});
