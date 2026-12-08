// Offline study on web: signs a new learner up, turns on Study offline in
// Settings, waits for the service worker, then cuts the connection, reloads
// Today and plays a round from the pack. Back online, Today syncs it; the
// script prints the learner's sessions from the dev D1 to show it landed.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

// A fresh password per run: QA accounts never share a known one.
const PASSWORD = `qa-${randomBytes(12).toString("hex")}`;

const require = createRequire(import.meta.url);
const [pw, chrome, out] = process.argv.slice(2);
const { chromium } = require(pw);
const WEB = process.env.QA_WEB ?? "https://dev.rootedrussian.com";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: chrome });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("rootedrussian.analytics", "denied");
  } catch {}
});
const page = await ctx.newPage();
page.setDefaultTimeout(20_000);
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(`pageerror: ${e.stack ?? e}`));
page.on("requestfailed", (r) => {
  const url = r.url();
  if (!url.includes("dev-api.") && !url.includes("posthog")) {
    errors.push(`requestfailed: ${url} ${r.failure()?.errorText}`);
  }
});
let n = 0;
const shot = (name) =>
  page.screenshot({
    path: `${out}/${String(n++).padStart(2, "0")}-${name}.png`,
  });
const text = async () =>
  (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 200);

const email = `offline-qa-${Date.now()}@test.rootedrussian.com`;
await page.goto(`${WEB}/login?mode=signup`, { waitUntil: "networkidle" });
await page.getByLabel("Email").fill(email);
await page.getByLabel("Password").fill(PASSWORD);
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForURL(/onboarding/, { timeout: 30_000 });
const click = (name) =>
  page.getByRole("button", { exact: true, name }).first().click();
await page.getByLabel(/name/i).first().fill("Sam");
await click("Continue");
await page.getByText("Travel", { exact: true }).click();
await page.getByText("Yes", { exact: true }).click();
await page.getByText("None yet", { exact: true }).click();
await page.getByText("10 minutes", { exact: true }).click();
await page.getByText("No emails", { exact: true }).click();
await page.waitForTimeout(1500);
await click("Continue");
await page.waitForTimeout(1500);
await page
  .getByRole("button", { name: "Not now" })
  .click({ timeout: 5000 })
  .catch(() => {});
await page.waitForTimeout(1500);
console.log("after onboarding:", page.url().replace(WEB, ""), await text());

await page.goto(`${WEB}/settings`, { waitUntil: "networkidle" });
await page
  .getByRole("switch", { name: /Study offline/ })
  .check({ force: true });
await page.getByText(/ready until/).waitFor({ timeout: 30_000 });
await shot("settings-on");
console.log(
  "settings:",
  (await page.getByText(/ready until/).innerText()).trim()
);

// The service worker controls pages after it activates and they reload.
await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
await page.goto(`${WEB}/today`, { waitUntil: "networkidle" });
await page.waitForTimeout(3000);
const caches = await page.evaluate(async () => {
  const out = {};
  for (const name of await caches.keys()) {
    const keys = await (await caches.open(name)).keys();
    out[name] = keys.map((k) => new URL(k.url).pathname);
  }
  return { controlled: Boolean(navigator.serviceWorker.controller), out };
});
console.log(
  "sw:",
  caches.controlled,
  Object.fromEntries(
    Object.entries(caches.out).map(([k, v]) => [
      k,
      k.startsWith("pages") ? v : v.length,
    ])
  )
);

await ctx.setOffline(true);
await page.goto(`${WEB}/today`, { waitUntil: "load" }).catch((e) => {
  console.log("offline reload failed:", String(e).slice(0, 200));
});
await page.waitForTimeout(3000);
await shot("today-offline");
console.log("today offline:", await text());

await page
  .getByText(/^(Start|Continue) round$/)
  .first()
  .click();
await page.waitForURL(/study/);
const PREFER = [
  /^Learn it$/,
  /^Remembered$/,
  /^Got it/,
  /^Continue/,
  /^Next/,
  /^Check/,
];
let answered = 0;
for (let step = 0; step < 80; step++) {
  await page.waitForTimeout(800);
  if (
    await page
      .getByText("Round done.")
      .isVisible()
      .catch(() => false)
  ) {
    break;
  }
  if (step % 6 === 0) {
    await shot(`card-${step}`);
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
    const opt = page.locator("[role=radio], [data-choice], li button").first();
    if (await opt.isVisible().catch(() => false)) {
      await opt.click({ timeout: 3000 }).catch(() => {});
      clicked = true;
    }
  }
  answered += clicked ? 1 : 0;
}
await shot("round-end");
console.log("round end:", page.url().replace(WEB, ""), await text());
const pending = await page.evaluate(() => {
  const data = JSON.parse(localStorage.getItem("rooted-ru.offline") ?? "{}");
  return (data.rounds ?? []).map((r) => ({
    answers: r.answers.length,
    status: r.status,
    synced: r.syncedAnswers ?? 0,
  }));
});
console.log("clicks:", answered, "rounds on device:", JSON.stringify(pending));

await ctx.setOffline(false);
await page.goto(`${WEB}/today`, { waitUntil: "networkidle" });
await page.waitForTimeout(4000);
await shot("today-online");
console.log("today online:", await text());
const after = await page.evaluate(() => {
  const data = JSON.parse(localStorage.getItem("rooted-ru.offline") ?? "{}");
  return { pack: Boolean(data.pack), rounds: (data.rounds ?? []).length };
});
console.log("device after sync:", JSON.stringify(after));

const sql = `select s.status, s.local_date, (select count(*) from study_session_card c where c.session_id = s.id and c.answered_at is not null) as answered from study_session s join user u on u.id = s.user_id where u.email = '${email}'`;
console.log(
  execFileSync("scripts/qa/d1.sh", [sql], { encoding: "utf-8" }).trim()
);
console.log(
  "errors:",
  errors.length,
  errors.filter((e) => !e.startsWith("Failed to load resource"))
);
await browser.close();
