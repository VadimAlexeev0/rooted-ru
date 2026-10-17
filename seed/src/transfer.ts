// Copies a finished AI enrichment run's stored model responses from one D1
// database to another built from the same seed, so the model is paid once
// and both get identical output.
//
//   pnpm --filter @rooted-ru/seed transfer --from <name-prefix> --to <name-prefix> --run <id> [--apply]
//
// Without --apply it only reports how the ids map. With it, it inserts the run
// and its responses into the target; then press Replay on that run in
// /admin/ai there, which applies them through the same parser and apply step
// as the original run, without calling the model.
//
// Words are matched by slug and sentences by source_ref. Every id the run
// refers to must exist in the target, or nothing is written.
//
// Needs CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_API_TOKEN or a wrangler login.

import { parseArgs } from "node:util";

import { findDatabase, run } from "./d1";
import { emptyMissing, remapMessage, remapWordIds } from "./transfer-ids";
import type { IdMaps } from "./transfer-ids";

const PAGE = 5000;
const RESPONSE_PAGE = 50;

const { values } = parseArgs({
  options: {
    apply: { default: false, type: "boolean" },
    from: { type: "string" },
    run: { type: "string" },
    to: { type: "string" },
  },
});
if (!(values.from && values.to && values.run)) {
  throw new Error("pass --from <name-prefix> --to <name-prefix> --run <id>");
}
const runId = Number(values.run);

async function rows(
  database: string,
  statement: string,
  params: unknown[] = []
): Promise<Record<string, unknown>[]> {
  const [result] = await run(database, statement, params);
  return result?.results ?? [];
}

/** id → key for a whole table, read in pages. */
async function keys(
  database: string,
  table: "word" | "sentence",
  column: "slug" | "source_ref"
): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  let after = 0;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- pages are sequential
    const page = await rows(
      database,
      `select id, ${column} as key from ${table} where id > ? order by id limit ${PAGE}`,
      [after]
    );
    for (const row of page) {
      out.set(row.id as number, row.key as string);
    }
    if (page.length < PAGE) {
      return out;
    }
    after = page.at(-1)?.id as number;
  }
}

function join(
  from: Map<number, string>,
  to: Map<number, string>
): Map<number, number> {
  const byKey = new Map([...to].map(([id, key]) => [key, id]));
  const out = new Map<number, number>();
  for (const [id, key] of from) {
    const target = byKey.get(key);
    if (target !== undefined) {
      out.set(id, target);
    }
  }
  return out;
}

const source = await findDatabase(values.from);
const target = await findDatabase(values.to);
if (source === target) {
  throw new Error("--from and --to are the same database");
}

const [aiRun] = await rows(source, "select * from ai_run where id = ?", [
  runId,
]);
if (!aiRun) {
  throw new Error(`no run ${runId}`);
}
if (aiRun.kind !== "enrich" || aiRun.status === "running") {
  throw new Error("only a finished enrichment run can be transferred");
}

const responses: Record<string, unknown>[] = [];
for (let after = 0; ;) {
  // oxlint-disable-next-line no-await-in-loop -- pages are sequential
  const page = await rows(
    source,
    `select * from ai_response where run_id = ? and id > ? order by id limit ${RESPONSE_PAGE}`,
    [runId, after]
  );
  responses.push(...page);
  if (page.length < RESPONSE_PAGE) {
    break;
  }
  after = page.at(-1)?.id as number;
}

const [fromWords, toWords, fromSentences, toSentences] = await Promise.all([
  keys(source, "word", "slug"),
  keys(target, "word", "slug"),
  keys(source, "sentence", "source_ref"),
  keys(target, "sentence", "source_ref"),
]);
const maps: IdMaps = {
  sentences: join(fromSentences, toSentences),
  words: join(fromWords, toWords),
};

const missing = emptyMissing();
const runWordIds = remapWordIds(
  JSON.parse(aiRun.word_ids as string) as number[],
  maps,
  missing
);
const copies = responses.map((response): Record<string, unknown> => ({
  ...response,
  content: remapMessage(response.content as string, maps, missing),
  request: remapMessage(response.request as string, maps, missing),
  word_ids: JSON.stringify(
    remapWordIds(
      JSON.parse(response.word_ids as string) as number[],
      maps,
      missing
    )
  ),
}));

console.error(
  `run ${runId}: ${runWordIds.length} words, ${responses.length} responses, $${Number(aiRun.cost_usd).toFixed(4)}`
);
console.error(
  `matched ${maps.words.size}/${fromWords.size} words and ${maps.sentences.size}/${fromSentences.size} sentences by key`
);
// An id the source doesn't have either (a model answering with word 0) never
// applied there; it stays as it is and fails to apply the same way here.
for (const id of missing.words) {
  if (!fromWords.has(id)) {
    missing.words.delete(id);
  }
}
for (const id of missing.sentences) {
  if (!fromSentences.has(id)) {
    missing.sentences.delete(id);
  }
}
if (missing.words.size > 0 || missing.sentences.size > 0) {
  const sample = [...missing.words]
    .slice(0, 10)
    .map((id) => fromWords.get(id))
    .join(", ");
  throw new Error(
    `the target lacks ${missing.words.size} words (${sample}) and ${missing.sentences.size} sentences this run uses; load the same seed there first`
  );
}
if (!values.apply) {
  console.error("dry run: every id maps. Pass --apply to copy the run.");
  process.exit(0);
}

const [already] = await rows(
  target,
  "select id from ai_run where kind = ? and model = ? and created_at = ?",
  [aiRun.kind, aiRun.model, aiRun.created_at]
);
if (already) {
  throw new Error(`the target already has this run as run ${already.id}`);
}

const [inserted] = await rows(
  target,
  `insert into ai_run (kind, model, status, scope, word_ids, applied, failed, cost_usd, estimate_usd, input_tokens, output_tokens, error, created_at, finished_at)
   values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning id`,
  [
    aiRun.kind,
    aiRun.model,
    aiRun.status,
    aiRun.scope,
    JSON.stringify(runWordIds),
    aiRun.applied,
    aiRun.failed,
    aiRun.cost_usd,
    aiRun.estimate_usd,
    aiRun.input_tokens,
    aiRun.output_tokens,
    aiRun.error,
    aiRun.created_at,
    aiRun.finished_at,
  ]
);
const newRunId = inserted?.id as number;
for (const [index, copy] of copies.entries()) {
  // Responses keep their order: when a word is answered twice, the later
  // answer wins on replay.
  // oxlint-disable-next-line no-await-in-loop -- inserts are ordered
  await run(
    target,
    `insert into ai_response (run_id, batch_id, custom_id, status, stop_reason, error, content, request, word_ids, input_tokens, output_tokens, cost_usd, created_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newRunId,
      copy.batch_id,
      copy.custom_id,
      copy.status,
      copy.stop_reason,
      copy.error,
      copy.content,
      copy.request,
      copy.word_ids,
      copy.input_tokens,
      copy.output_tokens,
      copy.cost_usd,
      copy.created_at,
    ]
  );
  if ((index + 1) % 100 === 0) {
    console.error(`${index + 1}/${copies.length}`);
  }
}
console.error(
  `copied as run ${newRunId}. Press Replay on it in /admin/ai on the target to apply it.`
);
