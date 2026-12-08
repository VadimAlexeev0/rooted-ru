// Deals one round of every practice mode for a fresh dev learner and prints
// it, to check the generators against real content (docs/practice-modes.md).
// Signs up a throwaway account, marks a spread of words studied (some with
// lapses) and grants it Premium in the dev D1, then calls the API.
//   node scripts/qa/practice-rounds.mjs [studied words, default 150] [mode ...]
// Dev only: it writes to the database.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// practice-tour.mjs signs in as this learner later, so pass the same
// QA_PASSWORD to both. Otherwise each run gets a fresh one.
const PASSWORD =
  process.env.QA_PASSWORD ?? `qa-${randomBytes(12).toString("hex")}`;

const API = "https://dev-api.rootedrussian.com";
const WEB = "https://dev.rootedrussian.com";
const here = dirname(fileURLToPath(import.meta.url));
const [countArg, ...only] = process.argv.slice(2);
const studied = Number(countArg ?? 150);

function d1(sql) {
  const run = spawnSync(join(here, "d1.sh"), [sql], {
    encoding: "utf8",
    env: { ...process.env, STAGE: "dev" },
  });
  if (run.status !== 0) {
    throw new Error(run.stdout + run.stderr);
  }
  return run.stdout.trim();
}

let cookie = "";
async function call(path, body) {
  const response = await fetch(`${API}${path}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", cookie, origin: WEB },
    method: body === undefined ? "GET" : "POST",
  });
  const set = response.headers.getSetCookie?.() ?? [];
  if (set.length > 0) {
    cookie = set.map((each) => each.split(";")[0]).join("; ");
  }
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${response.status} ${path}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}
const rpc = async (path, input) =>
  (await call(`/rpc/${path}`, { json: input ?? null })).json;

const email = `practice-qa-${Date.now()}@test.rootedrussian.com`;
await call("/api/auth/sign-up/email", {
  email,
  name: "Practice QA",
  password: PASSWORD,
});
const session = await call("/api/auth/get-session");
const userId = session.user.id;
const now = Date.now();
d1(
  `insert into entitlement (user_id, source, status, expires_at) values ('${userId}', 'admin', 'active', null)`
);
// Mostly common words, as a learner would have; every fifth has lapsed and
// every third is still young.
d1(`insert into user_word_state (user_id, word_id, difficulty, due, engine_version, lapses, last_review, learning_step, phase, reps, scheduled_days, stability, write_key)
  select '${userId}', id, 5, ${now + 86_400_000}, 'qa', case when id % 5 = 0 then 1 else 0 end, ${now}, 0, 'review', 3, 3,
    case when id % 3 = 0 then 2 else 40 end, 'qa'
  from word where review = 'approved' and held_reason is null and frequency_rank <= 1500
  order by random() limit ${studied}`);
console.log(`${email} (${userId}): ${studied} studied words\n`);

const modes = await rpc("practice/modes");
console.log(
  "modes:",
  modes
    .map((each) => `${each.mode}${each.available ? "" : " (off)"}`)
    .join(", ")
);

const plain = (text) => text.replaceAll("́", "'");
for (const { mode } of modes) {
  if (only.length > 0 && !only.includes(mode)) {
    continue;
  }
  const round = await rpc("practice/round", { mode });
  console.log(`\n=== ${mode} ===`);
  if (round.kind === "match") {
    for (const board of round.boards) {
      console.log(board.heading ? `  [root ${board.heading}]` : "  [board]");
      for (const pair of board.pairs) {
        console.log(`    ${plain(pair.lemma)} = ${pair.gloss}`);
      }
    }
    continue;
  }
  for (const question of round.questions) {
    if (question.kind === "stress") {
      const at = question.answers[0];
      const marked = `${question.text.slice(0, at + 1)}'${question.text.slice(at + 1)}`;
      console.log(`  ${marked}  (${question.en})`);
      continue;
    }
    const options = question.options
      .map((option, index) =>
        question.answers.includes(index) ? `[${plain(option)}]` : plain(option)
      )
      .join(" / ");
    console.log(`  ${plain(question.ru)}`);
    const extra = [question.en, question.hint].filter(Boolean).join(" · ");
    if (extra) {
      console.log(`      ${extra}`);
    }
    console.log(`      ${options}`);
    if (question.explain) {
      console.log(`      → ${plain(question.explain)}`);
    }
  }
}
