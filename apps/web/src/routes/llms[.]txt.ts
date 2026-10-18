import { PLANS, TRIAL_DAYS } from "@rooted-ru/client/billing/plans";
import { createFileRoute } from "@tanstack/react-router";

import { PUBLIC_PAGES } from "@/lib/public-pages";
import { SITE_URL } from "@/lib/site";
import { APPS_LIVE } from "@/lib/store-links";

// A plain-language summary of the site for AI assistants (llmstxt.org).
// Prerendered from the page list and the Premium plans, so it can't drift
// from either.
const pages = PUBLIC_PAGES.map(
  (page) => `- [${page.title}](${SITE_URL}${page.path}): ${page.summary}`
).join("\n");

const LLMS_TXT = `# Rooted Russian

> Rooted Russian is a Russian vocabulary app for English speakers, on the web${APPS_LIVE ? ", iPhone and Android" : ""}. It teaches the words Russians use most, most common first, with stress marks and audio, and brings each word back just before you'd forget it. It is the vocabulary part of learning Russian, not a complete course: it doesn't teach grammar or conversation.

## Key facts

- Vocabulary first. Vocabulary is the foundation of a language and matters more than grammar early on: get an ending wrong and you sound a little funny, but people still understand you. Without the word, there's nothing to say.
- Words come in order of how often Russians use them, so study time goes to the words you'll meet most.
- Words are grouped by root. When a new word shares a root with one you know, the app shows it, so each word makes the next one easier.
- Every word shows its stress mark and is spelled with ё where Russian uses it, and has audio.
- Reviews are scheduled with FSRS, a modern spaced repetition algorithm. There is no self-rating scale: the learner says whether they remembered, picks the meaning or types the word, and the app turns that into the rating.
- No placement test: the app estimates your level from your answers, shown as roughly how many of the most common words you know.
- Free to start: create an account, answer a few questions, and the first round starts straight away.
- Content comes from Wiktionary and Tatoeba contributors, with licences listed on the sources page.

## Pricing

- Free: unlimited reviews and new words, search, word detail and audio. Core study is never paywalled, and you keep every word you learned.
- Premium: ${PLANS.monthly.price} a month or ${PLANS.yearly.price} a year, with a ${TRIAL_DAYS}-day free trial. Adds all Explore sets, practice games, typing and listening.

## Pages

${pages}
`;

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: () =>
        new Response(LLMS_TXT, {
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }),
    },
  },
});
