// Loads seed SQL into a remote D1 database, one statement per request.
//
//   pnpm --filter @rooted-ru/seed load --database <name-prefix> [--file build/seed.sql]
//
// `wrangler d1 execute --file` goes through D1's import API, which cancels a
// large import part-way ("no poll() received"). Each seed statement is under
// D1's 100 KB statement limit, so this sends them to the query endpoint one at
// a time instead. The load isn't atomic, but the seed SQL is idempotent, so a
// failed load is fixed by running it again.
//
// Needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

const API = "https://api.cloudflare.com/client/v4";
const ATTEMPTS = 4;

const { values } = parseArgs({
  options: {
    database: { type: "string" },
    file: {
      default: path.resolve(import.meta.dirname, "../build/seed.sql"),
      type: "string",
    },
  },
});

const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!(account && token && values.database)) {
  throw new Error(
    "set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, and pass --database"
  );
}

class ApiError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "ApiError";
    this.retryable = retryable;
  }
}

interface ApiResponse<T> {
  success: boolean;
  errors: { code: number; message: string }[];
  result: T;
}

async function api<T>(pathname: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}/accounts/${account}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  const body = (await response.json()) as ApiResponse<T>;
  if (!(response.ok && body.success)) {
    const messages = body.errors.map((e) => e.message).join("; ");
    throw new ApiError(
      `${response.status} ${messages || response.statusText}`,
      response.status >= 500 || response.status === 429
    );
  }
  return body.result;
}

/** The one database whose name starts with the prefix (Alchemy adds a suffix). */
async function findDatabase(prefix: string): Promise<string> {
  const databases = await api<{ name: string; uuid: string }[]>(
    `/d1/database?name=${encodeURIComponent(prefix)}&per_page=100`
  );
  const matches = databases.filter((d) => d.name.startsWith(prefix));
  const [only] = matches;
  if (matches.length !== 1 || !only) {
    throw new Error(
      `expected one database named ${prefix}*, found ${matches.length}`
    );
  }
  console.error(`loading into ${only.name}`);
  return only.uuid;
}

async function run(database: string, statement: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- retries are sequential
      await api(`/d1/database/${database}/query`, {
        body: JSON.stringify({ sql: statement }),
        method: "POST",
      });
      return;
    } catch (error) {
      // Only retry when the request may not have run: a SQL error is final,
      // and replaying an INSERT that did commit would fail on its unique key.
      const retryable = !(error instanceof ApiError) || error.retryable;
      if (!retryable || attempt >= ATTEMPTS) {
        throw error;
      }
      console.error(`  retrying after: ${(error as Error).message}`);
      // oxlint-disable-next-line no-await-in-loop -- backoff between retries
      await sleep(attempt * 2000);
    }
  }
}

const database = await findDatabase(values.database);
const sql = await readFile(values.file, "utf-8");
const statements = sql.split("\n").filter((line) => line.trim().length > 0);
const started = Date.now();
for (const [index, statement] of statements.entries()) {
  const t0 = Date.now();
  try {
    // Statements depend on the ones before them, so they run in order.
    // oxlint-disable-next-line no-await-in-loop
    await run(database, statement);
  } catch (error) {
    console.error(`statement ${index + 1}: ${statement.slice(0, 200)}`);
    throw error;
  }
  const ms = Date.now() - t0;
  if (ms > 5000 || (index + 1) % 25 === 0) {
    console.error(`${index + 1}/${statements.length} (${ms} ms)`);
  }
}
console.error(
  `loaded ${statements.length} statements in ${Math.round((Date.now() - started) / 1000)} s`
);
