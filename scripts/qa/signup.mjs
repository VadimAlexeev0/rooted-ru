import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";

// A fresh password per run: QA accounts never share a known one.
const PASSWORD = `qa-${randomBytes(12).toString("hex")}`;

const require = createRequire(import.meta.url);
const [pw, chrome, out] = process.argv.slice(2);
const { chromium } = require(pw);
const WEB = process.env.QA_WEB ?? "https://dev.rootedrussian.com";
const browser = await chromium.launch({ executablePath: chrome });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("rootedrussian.analytics", "denied");
  } catch {}
});
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(`${WEB}/`, { waitUntil: "networkidle" });
await page.getByText("Start learning").first().click();
await page.waitForURL(/login\?mode=signup/);
await page
  .getByLabel("Email")
  .fill(`web-qa-${Date.now()}@test.rootedrussian.com`);
await page.getByLabel("Password").fill(PASSWORD);
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForURL(/onboarding/, { timeout: 30000 });
await page.waitForLoadState("networkidle");
await page.screenshot({ path: `${out}/web-signup-onboarding.png` });
console.log(
  "landed:",
  page.url(),
  "errors:",
  errors.length,
  errors.slice(0, 3)
);
await browser.close();
