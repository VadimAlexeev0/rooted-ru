// Test-mode Stripe checkout on dev, end to end. Usage: node checkout.mjs <pw> <chrome> <jar> <out>
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const [pw, chrome, jar, out] = process.argv.slice(2);
const { chromium } = require(pw);
const WEB = process.env.QA_WEB ?? "https://dev.rootedrussian.com";
const cookies = readFileSync(jar, "utf8")
  .split("\n")
  .filter((l) => l.startsWith("#HttpOnly_") || (l && !l.startsWith("#")))
  .map((l) => l.replace(/^#HttpOnly_/, "").split("\t"))
  .filter((p) => p.length >= 7)
  .map(([domain, , path, secure, expires, name, value]) => ({
    domain,
    path,
    secure: secure === "TRUE",
    expires: Number(expires),
    name,
    value,
    httpOnly: true,
    sameSite: "Lax",
  }));
const browser = await chromium.launch({
  executablePath: chrome,
  headless: false,
});
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  userAgent:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
});
await ctx.addCookies(cookies);
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("rootedrussian.analytics", "denied");
  } catch {}
});
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on(
  "console",
  (m) => m.type() === "error" && console.log("console:", m.text())
);
try {
  await page.goto(`${WEB}/premium`, {
    waitUntil: "networkidle",
  });
  const consent = page.getByRole("button", { name: "No thanks" });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  await page.getByRole("button", { name: /free trial|Subscribe/ }).click();
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 30000 });
  await page.waitForLoadState("networkidle");
  await page.screenshot({ fullPage: true, path: `${out}/checkout-stripe.png` });
  console.log("on stripe:", page.url().slice(0, 60));
  await page.getByPlaceholder("1234 1234 1234 1234").fill("4242424242424242");
  await page.getByPlaceholder("MM / YY").fill("12 / 34");
  await page.getByPlaceholder("CVC").fill("123");
  await page.getByPlaceholder("Full name on card").fill("Test Learner");
  await page.getByPlaceholder("Postal code").fill("SW1A 1AA");
  await page.getByRole("button", { name: /Start trial|Subscribe/ }).click();
  await page.waitForURL(/rootedrussian\.com\/premium/, { timeout: 90000 });
  await page.screenshot({ path: `${out}/checkout-confirming.png` });
  await page.waitForTimeout(12000);
  await page.screenshot({ fullPage: true, path: `${out}/checkout-done.png` });
  console.log("back:", page.url());
  console.log((await page.locator("main").innerText()).slice(0, 600));
} catch (error) {
  console.log("failed:", String(error).slice(0, 300), page.url());
  await page.screenshot({ fullPage: true, path: `${out}/checkout-fail.png` });
  console.log(
    (
      await page
        .locator("main")
        .innerText()
        .catch(() => "")
    ).slice(0, 800)
  );
}
await browser.close();
