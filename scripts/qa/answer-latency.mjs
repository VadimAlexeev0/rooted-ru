// Times the study API the way a round uses it: signs a throwaway learner up,
// starts their first round and answers up to ten cards, printing how long
// each call took. Baselines come first, so a slow answer can be split into
// network (GET /), session lookup (healthCheck signed in) and the answer's
// own queries.
//   node scripts/qa/answer-latency.mjs
// QA_API picks the stage (dev by default). Answers are simple: learn new
// words, remember reviews, pick the first option, type a wrong word.

const API = process.env.QA_API ?? "https://dev-api.rootedrussian.com";
const ORIGIN = API.replace("-api.", ".").replace("//api.", "//");
const TIME_ZONE = "Europe/London";

const headers = { "Content-Type": "application/json", Origin: ORIGIN };
const signUp = await fetch(`${API}/api/auth/sign-up/email`, {
  body: JSON.stringify({
    email: `qa-latency-${Date.now()}@example.com`,
    name: "Latency",
    password: `qa-${crypto.randomUUID()}`,
  }),
  headers,
  method: "POST",
});
if (!signUp.ok) {
  throw new Error(`sign-up failed: ${signUp.status}`);
}
headers.Cookie = signUp.headers
  .getSetCookie()
  .map((cookie) => cookie.split(";")[0])
  .join("; ");

async function rpc(path, json) {
  const started = performance.now();
  const response = await fetch(`${API}/rpc/${path}`, {
    body: JSON.stringify({ json }),
    headers,
    method: "POST",
  });
  const ms = Math.round(performance.now() - started);
  const body = await response.json();
  if (!response.ok) {
    throw new Error(`${path} ${response.status}: ${JSON.stringify(body)}`);
  }
  return { body: body.json, ms };
}

const answerFor = (card) => {
  switch (card.prompt) {
    case "intro": {
      return { choice: "learn", prompt: "intro" };
    }
    case "recall": {
      return { prompt: "recall", remembered: true };
    }
    case "type": {
      return { prompt: "type", typed: "нет" };
    }
    default: {
      return { choice: 0, prompt: card.prompt };
    }
  }
};

const median = (times) =>
  times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)];

async function baseline(label, call) {
  const times = [];
  for (let n = 0; n < 5; n += 1) {
    const started = performance.now();
    // oxlint-disable-next-line no-await-in-loop -- one at a time, for timing
    await call();
    times.push(Math.round(performance.now() - started));
  }
  console.log(`${label.padEnd(22)} median ${median(times)} ms`);
}

const root = await fetch(`${API}/`);
console.log(`colo ${root.headers.get("cf-ray")?.split("-")[1] ?? "?"}`);
await baseline("GET / (no database)", () =>
  fetch(`${API}/`).then((r) => r.text())
);
await baseline("healthCheck, signed in", () => rpc("healthCheck", undefined));
await baseline("profile/get", () => rpc("profile/get", undefined));

await rpc("profile/skipOnboarding", { timeZone: TIME_ZONE });
const sessionId = crypto.randomUUID();
const start = await rpc("study/start", { sessionId, timeZone: TIME_ZONE });
console.log(`start ${start.ms} ms, ${start.body.cards.length} cards`);
const times = [];
let cards = start.body.cards.toSorted((a, b) => a.sortKey - b.sortKey);
for (let n = 0; n < 10; n += 1) {
  const card = cards.find((each) => !each.answered);
  if (!card) {
    break;
  }
  // oxlint-disable-next-line no-await-in-loop -- answers go in order
  const { body, ms } = await rpc("study/answer", {
    answer: answerFor(card),
    seq: card.seq,
    sessionId: start.body.id,
  });
  times.push(ms);
  console.log(`answer ${card.prompt.padEnd(6)} ${ms} ms`);
  card.answered = true;
  if (body.addedCard) {
    cards = [...cards, body.addedCard].toSorted(
      (a, b) => a.sortKey - b.sortKey
    );
  }
}
console.log(
  `answers: median ${median(times)} ms, worst ${Math.max(...times)} ms`
);
