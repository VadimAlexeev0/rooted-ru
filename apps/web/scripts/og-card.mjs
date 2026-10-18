// Draws a 1200×630 social card for a public page, in the site's light
// palette: wordmark, title, one line of summary, the domain and a Russian
// word in the corner.
//   node apps/web/scripts/og-card.mjs <playwright-core dir> <chrome> \
//     <path> "<title>" "<summary>" "<word>"
// writes apps/web/public/og<path>.png (e.g. /learn/russian-cases →
// public/og/learn/russian-cases.png), the image marketingHead() points at.
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const [pw, chrome, page, title, summary, word] = process.argv.slice(2);
if (!(pw && chrome && page?.startsWith("/") && title && summary && word)) {
  throw new Error(
    'usage: og-card.mjs <pw> <chrome> </path> "<title>" "<summary>" "<word>"'
  );
}
const { chromium } = require(pw);

const web = path.join(import.meta.dirname, "..");
// The site's fonts are packages/ui dependencies.
const fonts = path.join(
  web,
  "../../packages/ui/node_modules/@fontsource-variable"
);
// Inlined: a page made with setContent can't load file:// fonts.
const font = (name, file) =>
  `data:font/woff2;base64,${readFileSync(path.join(fonts, name, "files", file)).toString("base64")}`;
const out = path.join(web, "public", `og${page}.png`);
mkdirSync(path.dirname(out), { recursive: true });

const escape = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const html = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Literata; src: url(${font("literata", "literata-latin-wght-normal.woff2")}); font-weight: 200 900; }
@font-face { font-family: Literata; src: url(${font("literata", "literata-cyrillic-wght-normal.woff2")}); font-weight: 200 900; unicode-range: U+0400-04FF, U+0301; }
@font-face { font-family: Golos; src: url(${font("golos-text", "golos-text-latin-wght-normal.woff2")}); font-weight: 400 900; }
@font-face { font-family: Golos; src: url(${font("golos-text", "golos-text-cyrillic-wght-normal.woff2")}); font-weight: 400 900; unicode-range: U+0400-04FF, U+0301; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; background: #f2f4ef; color: #1c211d; font-family: Golos; position: relative; }
.mark { position: absolute; left: 72px; top: 64px; font: 600 40px/1 Literata; color: #1f5a42; }
h1 { position: absolute; left: 72px; right: 72px; top: 170px; font: 500 76px/1.08 Literata; letter-spacing: -0.015em; }
p { position: absolute; left: 72px; right: 72px; top: 422px; font: 400 28px/1.3 Golos; color: #5e655b; }
.rule { position: absolute; left: 0; right: 0; top: 520px; border-top: 2px solid #8fa391; }
.site { position: absolute; left: 72px; top: 550px; font: 400 24px/1 Golos; color: #5e655b; }
.word { position: absolute; right: 72px; top: 548px; font: 600 32px/1 Literata; color: #9a5414; }
</style>
<div class="mark">rooted</div>
<h1>${escape(title)}</h1>
<p>${escape(summary)}</p>
<div class="rule"></div>
<div class="site">rootedrussian.com</div>
<div class="word" lang="ru">${escape(word)}</div>`;

const browser = await chromium.launch({ executablePath: chrome });
const tab = await browser.newPage({ viewport: { height: 630, width: 1200 } });
await tab.setContent(html, { waitUntil: "load" });
await tab.evaluate(() => document.fonts.ready);
await tab.screenshot({ path: out });
await browser.close();
console.log(`wrote ${path.relative(process.cwd(), out)}`);
