// Records the README's demo: a new learner's first study round on the web,
// at phone size. Signs a throwaway learner up, walks onboarding, then plays
// the round at a pace a viewer can follow. Writes <out>/round.webm and
// <out>/times.json (seconds into the video where the round starts and ends),
// which scripts/qa/readme-gif.sh trims into docs/images/study-round.gif.
//   node scripts/qa/readme-media.mjs <pw> <chrome> <out>
import { randomBytes } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

// A fresh password per run: QA accounts never share a known one.
const PASSWORD = `qa-${randomBytes(12).toString("hex")}`;

const require = createRequire(import.meta.url);
const [pw, chrome, out] = process.argv.slice(2);
const { chromium } = require(pw);
const WEB = process.env.QA_WEB ?? "https://dev.rootedrussian.com";
const VIEWPORT = { height: 760, width: 390 };

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: chrome });
const ctx = await browser.newContext({
  recordVideo: { dir: out, size: VIEWPORT },
  viewport: VIEWPORT,
});
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("rootedrussian.analytics", "denied");
  } catch {}
});
const page = await ctx.newPage();
const started = Date.now();
const at = () => (Date.now() - started) / 1000;
page.setDefaultTimeout(15_000);
const click = (name) =>
  page.getByRole("button", { exact: true, name }).first().click();
const pick = async (text) => {
  await page.getByText(text, { exact: true }).click();
  await page.waitForTimeout(600);
};

await page.goto(`${WEB}/login?mode=signup`, { waitUntil: "networkidle" });
await page
  .getByLabel("Email")
  .fill(`readme-${Date.now()}@test.rootedrussian.com`);
await page.getByLabel("Password").fill(PASSWORD);
await click("Create account");
await page.waitForURL(/onboarding/, { timeout: 30_000 });
await page.getByLabel("Your first name").fill("Sam");
await click("Continue");
await pick("Travel");
await pick("Yes");
await pick("None yet");
await pick("10 minutes");
await pick("Evening");
await click("Continue");
await click("Not now");
await page.getByRole("button", { name: "Not now" }).first().click();
const start = page.getByRole("button", { name: /^Start/ }).first();
await start.waitFor();
await page.waitForTimeout(1000);

const times = { start: at(), end: 0 };
const meanings = new Map();
await start.click();
// Each answer button in the order a learner would reach for it.
const NEXT = [/^Learn it$/, /^Remembered$/, /^Got it/, /^Continue/, /^Next/];
for (let step = 0; step < 40; step += 1) {
  // A pause long enough to read the card before it moves on.
  await page.waitForTimeout(1600);
  if (/Round done/.test(await page.locator("body").innerText())) {
    await page.waitForTimeout(2500);
    break;
  }
  // Learns each new word's meaning, so the checks can be answered right.
  const lines = (await page.locator("body").innerText())
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  // The meaning follows the "transliteration · part of speech" line, after
  // any emoji.
  const kind = lines.indexOf("New word");
  const facts = lines.findIndex((line, i) => i > kind && line.includes(" · "));
  if (kind !== -1 && facts !== -1) {
    meanings.set(lines[kind + 1], lines[facts + 1]?.replace(/^[^\p{L}]+/u, ""));
  }
  const check = lines.indexOf("Quick check");
  const meaning = check === -1 ? undefined : meanings.get(lines[check + 1]);
  if (meaning && !lines.includes("Continue")) {
    const option = page.getByRole("button", { name: meaning }).first();
    if (await option.isVisible().catch(() => false)) {
      await option.click({ timeout: 3000 }).catch(() => {});
      continue;
    }
  }
  let clicked = false;
  for (const name of NEXT) {
    const button = page.getByRole("button", { name }).first();
    if (await button.isVisible().catch(() => false)) {
      await button.click({ timeout: 3000 }).catch(() => {});
      clicked = true;
      break;
    }
  }
  if (!clicked) {
    // A multiple-choice check: pick the first option.
    await page
      .locator("li button, [role=radio]")
      .first()
      .click({ timeout: 3000 })
      .catch(() => {});
  }
}
times.end = at();

const video = page.video();
await ctx.close();
await browser.close();
renameSync(await video.path(), `${out}/round.webm`);
writeFileSync(`${out}/times.json`, JSON.stringify(times));
console.log(`round ${times.start.toFixed(1)}s to ${times.end.toFixed(1)}s`);
