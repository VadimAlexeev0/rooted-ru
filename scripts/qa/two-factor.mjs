// Admin two-factor sign-in on web, on dev: a new account is made an admin
// in the dev D1, turns two-factor on at /admin, signs out, and signs back
// in with an authenticator code. Screenshots go to <out>; the account's
// email, password and key go to <out>/account.json (git-ignored), so
// native checks can sign in with it. Nothing secret is printed.
//   node scripts/qa/two-factor.mjs <pw> <chrome> <out>
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { totpCode } from "./totp.mjs";

const require = createRequire(import.meta.url);
const [pw, chrome, out] = process.argv.slice(2);
const { chromium } = require(pw);
const WEB = "https://dev.rootedrussian.com";
const API = "https://dev-api.rootedrussian.com";
mkdirSync(out, { recursive: true });

const email = `two-factor-qa-${Date.now()}@test.rootedrussian.com`;
const password = `qa-${randomBytes(12).toString("hex")}`;
const signUp = await fetch(`${API}/api/auth/sign-up/email`, {
  body: JSON.stringify({ email, name: "Two-factor QA", password }),
  headers: { "Content-Type": "application/json", Origin: WEB },
  method: "POST",
});
if (!signUp.ok) {
  throw new Error(`sign-up failed: ${signUp.status} ${await signUp.text()}`);
}
execFileSync(path.join(import.meta.dirname, "d1.sh"), [
  `update user set role = 'admin' where email = '${email}'`,
]);
console.log("admin:", email);

const browser = await chromium.launch({ executablePath: chrome });
const errors = [];

async function newPage() {
  const context = await browser.newContext({
    viewport: { height: 900, width: 1280 },
  });
  await context.addInitScript(() => {
    try {
      localStorage.setItem("rootedrussian.analytics", "denied");
    } catch {}
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return page;
}

async function signIn(page) {
  await page.goto(`${WEB}/login?mode=signin`, { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { exact: true, name: "Sign in" }).click();
}

// Enrol.
const first = await newPage();
await signIn(first);
await first.waitForURL(/\/(?:today|onboarding)/u);
await first.goto(`${WEB}/admin`, { waitUntil: "networkidle" });
await first
  .getByRole("heading", { name: "Turn on two-factor sign-in" })
  .waitFor();
await first.screenshot({ path: `${out}/1-admin-gate.png` });
await first.getByLabel("Your password").fill(password);
await first.getByRole("button", { name: "Set up" }).click();
const key = (await first.locator("code").first().textContent()) ?? "";
const backupCodes = await first.locator("ul li").allTextContents();
await first.screenshot({ fullPage: true, path: `${out}/2-enrol.png` });
const enrolCode = totpCode(key);
await first.getByLabel("Six-digit code").fill(enrolCode);
await first.getByRole("button", { name: "Turn on" }).click();
await first.getByRole("heading", { name: "Overview" }).waitFor();
await first.screenshot({ path: `${out}/3-admin-overview.png` });
console.log("enrolled; backup codes:", backupCodes.length);
writeFileSync(
  `${out}/account.json`,
  JSON.stringify({ backupCodes, email, key, password }, null, 2)
);

// Sign in again in a fresh browser: the code step, then admin.
const second = await newPage();
await signIn(second);
await second.getByRole("heading", { name: "Two-factor sign-in" }).waitFor();
await second.screenshot({ path: `${out}/4-code-step.png` });
let code = totpCode(key);
// A fresh code, not the one just used to enrol.
while (code === enrolCode) {
  await sleep(2000);
  code = totpCode(key);
}
await second.getByLabel("Code").fill(code);
await second.getByRole("button", { exact: true, name: "Sign in" }).click();
await second.waitForURL(/\/(?:today|onboarding)/u);
await second.goto(`${WEB}/admin`, { waitUntil: "networkidle" });
await second.getByRole("heading", { name: "Overview" }).waitFor();
await second.screenshot({ path: `${out}/5-signed-in-admin.png` });
console.log("signed in with a code; console errors:", errors.length);
for (const error of errors.slice(0, 5)) {
  console.log(" ", error);
}
await browser.close();
