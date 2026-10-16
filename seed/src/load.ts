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
// Needs CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_API_TOKEN or a wrangler login.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { findDatabase, run } from "./d1";

const { values } = parseArgs({
  options: {
    database: { type: "string" },
    file: {
      default: path.resolve(import.meta.dirname, "../build/seed.sql"),
      type: "string",
    },
  },
});
if (!values.database) {
  throw new Error("pass --database <name-prefix>");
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
