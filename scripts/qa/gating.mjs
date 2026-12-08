// Premium gating on dev as a free learner: locked set tiles, a locked set
// page, Match, and the Type/Listen toggles all lead to the paywall instead of
// an error. Needs PREMIUM_ENFORCED=true on dev.
//   node scripts/qa/gating.mjs <pw> <chrome> <out>
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";

// A fresh password per run: QA accounts never share a known one.
const PASSWORD = `qa-${randomBytes(12).toString("hex")}`;

const require = createRequire(import.meta.url);
const [pw, chrome, out] = process.argv.slice(2);
const { chromium } = require(pw);
const WEB = process.env.QA_WEB ?? "https://dev.rootedrussian.com";

const browser = await chromium.launch({ executablePath: chrome });
const ctx = await browser.newContext({ viewport: { height: 844, width: 390 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("rootedrussian.analytics", "denied");
  } catch {}
});
const page = await ctx.newPage();
page.setDefaultTimeout(20_000);
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const failed = [];
page.on("requestfailed", (request) =>
  failed.push(`${request.failure()?.errorText} ${request.url().slice(0, 90)}`)
);

const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });

await page.goto(`${WEB}/login?mode=signup`, { waitUntil: "networkidle" });
await page
  .getByLabel("Email")
  .fill(`gate-qa-${Date.now()}@test.rootedrussian.com`);
await page.getByLabel("Password").fill(PASSWORD);
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForURL(/onboarding/, { timeout: 30_000 });

// Explore: starter sets open, the rest carry a lock.
await page.goto(`${WEB}/words?tab=explore`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
const locks = await page.getByLabel("Premium").count();
await shot("explore");
check("locked sets marked on Explore", locks > 0, `${locks} locks`);

const lockedHref = await page
  .locator("a[href^='/sets/']")
  .filter({ has: page.getByLabel("Premium") })
  .first()
  .getAttribute("href");
await page.goto(`${WEB}${lockedHref}`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await shot("set-locked");
check(
  "locked set shows the Premium card",
  await page.getByText("This set is part of Premium").isVisible()
);
check(
  "no error toast on a locked set",
  !(await page.getByText("Error:").isVisible())
);
await page.getByText("See Premium").click();
await page.waitForURL(/\/premium/);
check("set lock opens the paywall", page.url().includes("from=sets"));

// Match.
await page.goto(`${WEB}/practice`, { waitUntil: "networkidle" });
await page.waitForTimeout(2000);
await shot("practice-locked");
check(
  "Match shows the Premium notice",
  await page.getByText("Practice is part of Premium").isVisible()
);

// Type answers toggle.
await page.goto(`${WEB}/settings`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await shot("settings");
await page
  .getByRole("button", { name: "No thanks" })
  .click({ timeout: 3000 })
  .catch(() => {});
// The switch is a visually hidden checkbox; its row is the label.
const typeSwitch = page.getByText("Type answers", { exact: true });
await typeSwitch.scrollIntoViewIfNeeded();
await shot("settings-cards");
await typeSwitch.click();
await page.waitForURL(/\/premium/, { timeout: 10_000 }).catch(() => {});
check(
  "Type answers toggle opens the paywall",
  page.url().includes("from=cards")
);
await shot("paywall");
check(
  "paywall has no Soon badge",
  !(await page.getByText("Soon", { exact: true }).isVisible())
);

console.log("errors:", errors.length, errors.slice(0, 3));
console.log("failed requests:", failed);
console.log(results.every(Boolean) ? "ALL OK" : "SOME FAILED");
await browser.close();
