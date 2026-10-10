// Writes the seed SQL for D1 from seed/build/content.json.
//
//   pnpm --filter @rooted-ru/seed sql [--approve] [--in build/content.json] [--out build/seed.sql]
//
// --approve marks pending content approved (except held words). Use it for
// the dev stage only; prod content is approved by editors.

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { credits } from "./credits";
import { buildSeedSql } from "./sql";
import type { SeedContent } from "./types";

const root = path.resolve(import.meta.dirname, "..");
const { values } = parseArgs({
  options: {
    approve: { default: false, type: "boolean" },
    in: { default: path.join(root, "build/content.json"), type: "string" },
    out: { default: path.join(root, "build/seed.sql"), type: "string" },
  },
});

const raw = await readFile(values.in, "utf-8");
const content = JSON.parse(raw) as SeedContent;
// The run id is a hash of the content, so the same build always writes the
// same SQL and a changed build is told apart from the last one.
const run = createHash("sha256").update(raw).digest("hex").slice(0, 16);
const statements = buildSeedSql(content, credits, {
  approve: values.approve,
  run,
});
await writeFile(values.out, `${statements.join("\n")}\n`);
console.error(
  `wrote ${statements.length} statements for ${content.words.length} words to ${values.out} (run ${run})`
);
