// Checks /most-common-russian-words: every row is in the server-rendered
// HTML (what crawlers read), no horizontal scroll and no console errors on
// phone and desktop, with screenshots of the top and of the second section.
//   node scripts/qa/common-words.mjs <pw> <chrome> <out>
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const [pw, chrome, out] = process.argv.slice(2);
const { chromium } = require(pw);
const WEB = process.env.QA_WEB ?? "https://dev.rootedrussian.com";
const URL = `${WEB}/most-common-russian-words`;

const html = await (await fetch(URL)).text();
const rows = (html.match(/<th[^>]*scope="row"/g) ?? []).length;
console.log(`${rows === 1000 ? "OK  " : "FAIL"} ${rows} words in the HTML`);

const browser = await chromium.launch({ executablePath: chrome });
for (const [name, width, height] of [
  ["phone", 390, 844],
  ["desktop", 1280, 900],
]) {
  const page = await browser.newPage({ viewport: { height, width } });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(URL, { waitUntil: "networkidle" });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  console.log(
    `${!overflow && errors.length === 0 ? "OK  " : "FAIL"} ${name}: overflow ${overflow}, errors ${errors.length}`,
    errors.slice(0, 3)
  );
  await page.screenshot({ path: `${out}/common-${name}.png` });
  await page.locator("#from-101").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/common-${name}-2.png` });
}
await browser.close();
