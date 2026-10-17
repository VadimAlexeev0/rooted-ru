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
  headless: true,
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
  await page.getByRole("button", { name: "Manage subscription" }).click();
  await page.waitForURL(/billing\.stripe\.com/, { timeout: 30000 });
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${out}/portal.png` });
  console.log("portal:", page.url().slice(0, 50));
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
