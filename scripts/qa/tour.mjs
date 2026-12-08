// A design tour of the web app: signs a new learner up, walks every
// onboarding step and the paywall, plays the first round, then visits each
// learner page. At every stop it saves what fits on screen (<name>.png) and
// the whole page (<name>-full.png), on a desktop and a phone, for review.
//   node scripts/qa/tour.mjs <pw> <chrome> <out> [desk|phone]
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

// A fresh password per run: QA accounts never share a known one.
const PASSWORD = `qa-${randomBytes(12).toString("hex")}`;

const require = createRequire(import.meta.url);
const [pw, chrome, out, only] = process.argv.slice(2);
const { chromium } = require(pw);
const WEB = process.env.QA_WEB ?? "https://dev.rootedrussian.com";
// QA_SCALE=2 takes sharp screenshots for publishing; 1 is enough for review.
const SCALE = Number(process.env.QA_SCALE ?? 1);

const SIZES = {
  desk: { height: 900, width: 1440 },
  phone: { height: 844, width: 390 },
};

const browser = await chromium.launch({ executablePath: chrome });
const problems = [];

async function tour(label, viewport) {
  const dir = `${out}/${label}`;
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ deviceScaleFactor: SCALE, viewport });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("rootedrussian.analytics", "denied");
    } catch {}
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (e) => problems.push(`${label} ${page.url()} ${e}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("402")) {
      problems.push(`${label} ${page.url()} ${m.text().slice(0, 160)}`);
    }
  });
  let n = 0;
  const shot = async (name) => {
    await page.waitForTimeout(700);
    const file = `${dir}/${String((n += 1)).padStart(2, "0")}-${name}`;
    await page.screenshot({ path: `${file}.png` });
    const height = await page.evaluate(() => document.body.scrollHeight);
    if (height > viewport.height + 4) {
      await page.screenshot({ fullPage: true, path: `${file}-full.png` });
    }
  };
  const click = async (name) =>
    page.getByRole("button", { exact: true, name }).first().click();

  await page.goto(`${WEB}/`, { waitUntil: "networkidle" });
  await shot("welcome");
  await page.goto(`${WEB}/login?mode=signup`, { waitUntil: "networkidle" });
  await shot("signup");
  await page
    .getByLabel("Email")
    .fill(`tour-${label}-${Date.now()}@test.rootedrussian.com`);
  await page.getByLabel("Password").fill(PASSWORD);
  await click("Create account");
  await page.waitForURL(/onboarding/, { timeout: 30_000 });

  await shot("onboarding-name");
  await page.getByLabel("Your first name").fill("Sam");
  await click("Continue");
  await shot("onboarding-motivation");
  await page.getByText("Travel", { exact: true }).click();
  await page.waitForTimeout(600);
  await shot("onboarding-cyrillic");
  await page.getByText("Yes", { exact: true }).click();
  await page.waitForTimeout(600);
  await shot("onboarding-level");
  await page.getByText("None yet", { exact: true }).click();
  await page.waitForTimeout(600);
  await shot("onboarding-time");
  await page.getByText("10 minutes", { exact: true }).click();
  await page.waitForTimeout(600);
  await shot("onboarding-reminder");
  await page.getByText("Evening", { exact: true }).click();
  await page.waitForTimeout(600);
  await shot("onboarding-plan");
  await click("Continue");
  await shot("onboarding-pledge");
  await click("Not now");
  await shot("onboarding-paywall");
  await page.getByRole("button", { name: "Not now" }).first().click();
  await page.getByRole("button", { name: /^Start/ }).waitFor();
  await shot("onboarding-build");
  await page
    .getByRole("button", { name: /^Start/ })
    .first()
    .click();

  // The first round: one picture of each kind of card.
  const seen = new Set();
  const PREFER = [
    /^Learn it$/,
    /^Remembered$/,
    /^Got it/,
    /^Continue/,
    /^Next/,
    /^Check$/,
  ];
  for (let step = 0; step < 60; step += 1) {
    await page.waitForTimeout(800);
    if (/today/.test(page.url())) {
      break;
    }
    const text = (await page.locator("body").innerText())
      .replaceAll(/\s+/g, " ")
      .slice(0, 400);
    const kind =
      [
        "Round done",
        "New word",
        "Quick check",
        "Not quite",
        "Type",
        "Listen",
        "Do you remember",
      ].find((k) => text.includes(k)) ?? "other";
    if (!seen.has(kind)) {
      seen.add(kind);
      await shot(`study-${kind.toLowerCase().replaceAll(" ", "-")}`);
    }
    if (kind === "Round done") {
      await click("Done").catch(() => {});
      break;
    }
    let clicked = false;
    for (const re of PREFER) {
      const b = page.getByRole("button", { name: re }).first();
      if (
        (await b.isVisible().catch(() => false)) &&
        (await b.isEnabled().catch(() => false))
      ) {
        await b.click({ timeout: 3000 }).catch(() => {});
        clicked = true;
        break;
      }
    }
    if (!clicked) {
      await page
        .locator("li button, [role=radio]")
        .first()
        .click({ timeout: 3000 })
        .catch(() => {});
    }
  }
  // A Premium offer can follow the first round.
  await page
    .getByRole("button", { name: "Not now" })
    .first()
    .click({ timeout: 3000 })
    .then(() => shot("after-round-offer"))
    .catch(() => {});

  const visit = async (path, name) => {
    await page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
    await shot(name);
  };
  await visit("/today", "today");
  await visit("/words", "words-saved");
  await visit("/words?tab=explore", "words-explore");
  const word = await page
    .locator("a[href^='/words/']")
    .first()
    .getAttribute("href")
    .catch(() => null);
  await visit("/sets/time", "set-starter");
  await visit("/sets/food-and-drink", "set-locked");
  await visit(word ?? "/words/dom", "word");
  await visit("/words/dom", "word-dom");
  await visit("/progress", "progress");
  await visit("/progress/learning", "progress-stage");
  await visit("/settings", "settings");
  await visit("/premium", "premium");
  await visit("/practice", "practice");
  await visit("/alphabet", "alphabet");
  await visit("/alphabet/1", "alphabet-lesson");
  await ctx.close();
}

for (const [label, viewport] of Object.entries(SIZES)) {
  if (!only || only === label) {
    await tour(label, viewport);
  }
}
await browser.close();
console.log(problems.join("\n") || "no console errors");
