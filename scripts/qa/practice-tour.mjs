// Plays every practice mode in the browser for an existing learner (for
// example one made by practice-rounds.mjs) and screenshots the hub, a fresh
// question, an answered one and the finish screen of each mode.
//   node scripts/qa/practice-tour.mjs <pw> <chrome> <out> <email> [phone|desk]
// Answers are picked from the dealt round, the first one wrong on purpose so
// the feedback and the recap show.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const [pw, chrome, out, email, only] = process.argv.slice(2);
const { chromium } = require(pw);
const WEB = process.env.QA_WEB ?? "https://dev.rootedrussian.com";
// The learner's password: the QA_PASSWORD practice-rounds.mjs ran with.
const PASSWORD = process.env.QA_PASSWORD;
if (!PASSWORD) {
  throw new Error("Set QA_PASSWORD to the learner's password");
}
const MODES = [
  "match",
  "stress",
  "case",
  "phrase",
  "confusable",
  "aspect",
  "roots",
  "gender",
];
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: chrome });
const problems = [];
const sizes = [
  ["desk", { height: 900, width: 1440 }],
  ["phone", { height: 844, width: 390 }],
].filter(([label]) => !only || label === only);

for (const [label, viewport] of sizes) {
  const ctx = await browser.newContext({ deviceScaleFactor: 1, viewport });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("rootedrussian.analytics", "denied");
    } catch {}
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (error) => problems.push(`${label} ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") {
      problems.push(`${label} ${page.url()} ${message.text()}`);
    }
  });
  let round = null;
  page.on("response", async (response) => {
    if (response.url().includes("/rpc/practice/round") && response.ok()) {
      round = (await response.json()).json;
    }
  });
  const shot = (name) =>
    page.screenshot({ path: `${out}/${label}-${name}.png` });

  await page.goto(`${WEB}/login`, { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { exact: true, name: "Sign in" }).click();
  await page.waitForURL(/today|onboarding/, { timeout: 30_000 });

  await page.goto(`${WEB}/practice`, { waitUntil: "networkidle" });
  await shot("hub");

  for (const mode of MODES) {
    round = null;
    await page.goto(`${WEB}/practice/${mode}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await shot(`${mode}-1`);
    if (!round) {
      problems.push(`${label} ${mode}: no round`);
      continue;
    }
    if (round.kind === "match") {
      for (const [index, board] of round.boards.entries()) {
        const [first, second] = board.pairs;
        // One wrong pair, then every right one.
        if (first && second) {
          await page
            .getByRole("button", { exact: true, name: first.lemma })
            .click();
          await page
            .getByRole("button", { exact: true, name: second.gloss })
            .click();
          if (index === 0) {
            await shot(`${mode}-wrong`);
          }
        }
        for (const pair of board.pairs) {
          await page
            .getByRole("button", { exact: true, name: pair.lemma })
            .click();
          await page
            .getByRole("button", { exact: true, name: pair.gloss })
            .click();
        }
        await page.waitForTimeout(900);
      }
    } else {
      for (const [index, question] of round.questions.entries()) {
        const right = question.answers[0];
        const wrong =
          question.kind === "stress"
            ? question.vowels.find((vowel) => !question.answers.includes(vowel))
            : question.options.findIndex(
                (_, at) => !question.answers.includes(at)
              );
        const pick =
          index === 0 && wrong !== undefined && wrong !== -1 ? wrong : right;
        await page.locator(`[data-option="${pick}"]`).first().click();
        if (index === 0) {
          await page.waitForTimeout(350);
          await shot(`${mode}-2`);
        }
        await page.getByRole("button", { name: /^(Continue|Finish)$/ }).click();
      }
    }
    await page
      .getByText(/^(All matched\.|A clean sweep\.|Round done\.)$/)
      .waitFor();
    await page.waitForTimeout(400);
    await shot(`${mode}-done`);
  }
  await ctx.close();
}
await browser.close();
console.log(problems.length > 0 ? problems.join("\n") : "no problems");
