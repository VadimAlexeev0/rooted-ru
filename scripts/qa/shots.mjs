// Usage: node shots.mjs <playwright-core dir> <chrome> <cookie jar> <out dir> <path>...
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const [pw, chrome, jar, out, ...paths] = process.argv.slice(2);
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
const browser = await chromium.launch({ executablePath: chrome });
const problems = [];
for (const [label, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["desk", { width: 1280, height: 900 }],
]) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();
  page.on("pageerror", (e) =>
    problems.push(`${label} ${page.url()} ${e.message}`)
  );
  page.on("console", (m) => {
    if (m.type() === "error")
      problems.push(`${label} ${page.url()} ${m.text().slice(0, 160)}`);
  });
  for (const path of paths) {
    await page.goto(`${WEB}${path}`, {
      waitUntil: "networkidle",
    });
    await page.waitForTimeout(1200);
    const name =
      path.replaceAll(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home";
    await page.screenshot({
      fullPage: true,
      path: `${out}/${label}-${name}.png`,
    });
  }
  await ctx.close();
}
await browser.close();
console.log(problems.join("\n") || "no console errors");
