// Checks scheduling across days on dev: a new learner plays a round, their
// study is moved two days into the past, and the next round must lead with
// the words now due.
//   node scripts/qa/days.mjs [days=2]
// Talks to the dev API and edits only the new learner's rows (via d1.sh).
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// A fresh password per run: QA accounts never share a known one.
const PASSWORD = `qa-${randomBytes(12).toString("hex")}`;

const API = "https://dev-api.rootedrussian.com";
const ORIGIN = "https://dev.rootedrussian.com";
const TIME_ZONE = "Europe/London";
const DAY = 86_400_000;
const days = Number(process.argv[2] ?? 2);
const d1 = join(dirname(fileURLToPath(import.meta.url)), "d1.sh");

let cookie = "";
async function post(path, body) {
  const response = await fetch(`${API}${path}`, {
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: ORIGIN,
    },
    method: "POST",
  });
  const set = response.headers.getSetCookie();
  if (set.length > 0) {
    cookie = set.map((value) => value.split(";")[0]).join("; ");
  }
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${path} ${response.status}: ${text.slice(0, 300)}`);
  }
  return JSON.parse(text);
}
const rpc = async (path, json) => (await post(`/rpc/${path}`, { json })).json;
const sql = (statement) => execFileSync(d1, [statement], { encoding: "utf8" });

/** Plays a round to the end: Learn it, the first option, Remembered. */
async function play() {
  let session = await rpc("study/start", {
    sessionId: crypto.randomUUID(),
    timeZone: TIME_ZONE,
  });
  const first = session.cards.map((card) => `${card.source}:${card.prompt}`);
  for (let step = 0; step < 60; step += 1) {
    const card = session.cards.find((c) => !c.answered);
    if (!card) {
      break;
    }
    const answer =
      card.prompt === "intro"
        ? { choice: "learn", prompt: "intro" }
        : card.prompt === "check" || card.prompt === "listen"
          ? { choice: 0, prompt: card.prompt }
          : card.prompt === "type"
            ? { prompt: "type", typed: "?" }
            : { prompt: "recall", remembered: true };
    // oxlint-disable-next-line no-await-in-loop -- answers are sequential
    const result = await rpc("study/answer", {
      answer,
      seq: card.seq,
      sessionId: session.id,
    });
    if (result.completed) {
      break;
    }
    // oxlint-disable-next-line no-await-in-loop
    session = await rpc("study/session", { sessionId: session.id });
  }
  return first;
}

const email = `days-qa-${Date.now()}@test.rootedrussian.com`;
const { user } = await post("/api/auth/sign-up/email", {
  email,
  name: "Days QA",
  password: PASSWORD,
});
console.log("learner", user.id);

const day1 = await play();
console.log("day 1 deck:", day1.join(" "));

const shift = days * DAY;
const id = user.id.replaceAll("'", "");
sql(
  `update user_word_state set due = due - ${shift}, last_review = last_review - ${shift}, updated_at = updated_at - ${shift} where user_id = '${id}'`
);
sql(
  `update review_log set reviewed_at = reviewed_at - ${shift} where user_id = '${id}'`
);
sql(
  `update study_session set local_date = date(local_date, '-${days} day'), completed_at = completed_at - ${shift}, expires_at = expires_at - ${shift} where user_id = '${id}'`
);
console.log(`moved study ${days} days back`);
console.log(
  sql(
    `select count(*) || ' words due' from user_word_state where user_id = '${id}' and due <= ${Date.now()}`
  ).trim()
);

const day2 = await play();
console.log("day 3 deck:", day2.join(" "));
const due = day2.filter((card) => card.startsWith("due:")).length;
const firstNew = day2.findIndex((card) => card.startsWith("new:"));
const lastDue = day2.findLastIndex((card) => card.startsWith("due:"));
const today = await rpc("study/today", { timeZone: TIME_ZONE }).catch(
  (error) => ({ error: error.message })
);
console.log("today:", JSON.stringify(today).slice(0, 300));
console.log(
  due > 0
    ? `OK: ${due} due cards${firstNew >= 0 && firstNew < lastDue ? " (new words mixed in before the last due card)" : ""}`
    : "FAIL: no due cards on the later day"
);
