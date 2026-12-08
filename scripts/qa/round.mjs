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
page.setDefaultTimeout(15000);
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
page.on("response", async (r) => {
  if (r.status() >= 400) {
    let b = "";
    try {
      b = (await r.text()).slice(0, 400);
    } catch {}
    console.log(
      "HTTP",
      r.status(),
      r.request().method(),
      r.url().replace(/https:\/\/dev-api\.rootedrussian\.com/, ""),
      r.request().postData()?.slice(0, 300),
      "=>",
      b
    );
  }
});
await page.goto(`${WEB}/login?mode=signup`, {
  waitUntil: "networkidle",
});
await page
  .getByLabel("Email")
  .fill(`loop-qa-${Date.now()}@test.rootedrussian.com`);
await page.getByLabel("Password").fill(PASSWORD);
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForURL(/onboarding/, { timeout: 30000 });
await page
  .getByRole("button", { name: "No thanks" })
  .click()
  .catch(() => {});
await page.waitForTimeout(1500);
const PREFER = [
  /^Skip$/,
  /^Not now$/,
  /^Start round/i,
  /^Learn it$/,
  /^Remembered$/,
  /^Got it/,
  /^Continue/,
  /^Next/,
  /^Check/,
  /^Another round$/,
];
let last = "";
for (let step = 0; step < 80; step++) {
  await page.waitForTimeout(900);
  const buttons = await page
    .locator("button:visible, a[role=button]:visible")
    .evaluateAll((els) =>
      els
        .map((e) =>
          (e.getAttribute("aria-label") || e.innerText || "")
            .trim()
            .replace(/\s+/g, " ")
        )
        .filter(Boolean)
    );
  const text = (await page.locator("main, body").first().innerText())
    .replace(/\s+/g, " ")
    .slice(0, 160);
  const sig = page.url() + text;
  await page.screenshot({
    path: `${out}/${String(step).padStart(2, "0")}.png`,
  });
  console.log(
    step,
    page.url().replace(WEB, ""),
    "|",
    text.slice(0, 110),
    "| buttons:",
    JSON.stringify(buttons.slice(0, 8))
  );
  if (/\/today/.test(page.url()) && step > 5 && sig === last) break;
  last = sig;
  let clicked = false;
  for (const re of PREFER) {
    const b = page.getByRole("button", { name: re }).first();
    const ready =
      (await b.isVisible().catch(() => false)) &&
      (await b.isEnabled().catch(() => false));
    if (ready) {
      // A card animating out can detach mid-click: the next step retries.
      await b.click({ timeout: 3000 }).catch(() => {});
      clicked = true;
      break;
    }
  }
  if (!clicked) {
    // A multiple-choice card: pick the first option.
    const opt = page.locator("[role=radio], [data-choice], li button").first();
    if (await opt.isVisible().catch(() => false)) {
      await opt.click({ timeout: 3000 }).catch(() => {});
      clicked = true;
    }
  }
  if (!clicked) {
    const any = page.locator("button:visible").last();
    await any.click({ timeout: 3000 }).catch(() => {});
  }
}
console.log("errors:", errors.length, errors.slice(0, 5));
await browser.close();
