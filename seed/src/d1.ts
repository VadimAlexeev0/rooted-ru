// A minimal client for D1's HTTP query API, for the seed loader and the
// admin bootstrap. Needs CLOUDFLARE_ACCOUNT_ID (from the environment, or else
// from packages/infra/.env.dev.local or .env.prod.local: both stages share one
// account), plus CLOUDFLARE_API_TOKEN or a `wrangler login` on this machine.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const API = "https://api.cloudflare.com/client/v4";
const ATTEMPTS = 4;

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

/** Wrangler's OAuth tokens last about an hour; fetch a fresh one well before. */
const LOGIN_REFRESH_MS = 20 * 60_000;
let login: { token: string; at: number } | null = null;

/** The `wrangler login` token, refreshed by wrangler when it's stale. */
function loginToken(): string {
  if (login && Date.now() - login.at < LOGIN_REFRESH_MS) {
    return login.token;
  }
  let token = "";
  try {
    const output = execFileSync("pnpm", ["exec", "wrangler", "auth", "token"], {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    token = output.trim().split("\n").at(-1)?.trim() ?? "";
  } catch {
    token = "";
  }
  if (!token) {
    throw new Error(
      "set CLOUDFLARE_API_TOKEN, or run `pnpm dlx wrangler login` first"
    );
  }
  login = { at: Date.now(), token };
  return token;
}

/** The account id from a stage's local env file, when the shell has none. */
function accountFromEnvFile(): string | undefined {
  for (const stage of ["dev", "prod"]) {
    const file = path.join(
      import.meta.dirname,
      `../../packages/infra/.env.${stage}.local`
    );
    if (existsSync(file)) {
      const match = /^CLOUDFLARE_ACCOUNT_ID=(?<id>\S+)/mu.exec(
        readFileSync(file, "utf-8")
      );
      if (match?.groups?.id) {
        return match.groups.id;
      }
    }
  }
}

function credentials() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID || accountFromEnvFile();
  if (!account) {
    throw new Error("set CLOUDFLARE_ACCOUNT_ID");
  }
  return { account, token: process.env.CLOUDFLARE_API_TOKEN || loginToken() };
}

async function api<T>(pathname: string, init?: RequestInit): Promise<T> {
  const { account, token } = credentials();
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
export async function findDatabase(prefix: string): Promise<string> {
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
  console.error(`using ${only.name}`);
  return only.uuid;
}

export interface QueryResult {
  meta: { changes: number };
  results: Record<string, unknown>[];
}

/** Runs one statement, retrying only when it may not have reached D1. */
export async function run(
  database: string,
  statement: string,
  params: unknown[] = []
): Promise<QueryResult[]> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- retries are sequential
      return await api<QueryResult[]>(`/d1/database/${database}/query`, {
        body: JSON.stringify({ params, sql: statement }),
        method: "POST",
      });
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
