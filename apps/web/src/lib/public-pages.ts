// Every public page search engines and AI assistants should find. The Vite
// config prerenders and builds sitemap.xml from this list, and /llms.txt
// describes the site from it, so a new marketing page is one entry here.
// No imports, so the Vite config can load it.

export interface PublicPage {
  path: string;
  /** Used in llms.txt. */
  title: string;
  /** One factual sentence, used in llms.txt. */
  summary: string;
  /** When the page's content last changed (YYYY-MM-DD), for the sitemap. */
  updated: string;
  /** First published (YYYY-MM-DD), for articles. Defaults to `updated`. */
  published?: string;
  /**
   * Rendered at build time and served as a static file. Off for pages
   * that load data from the API on each request.
   */
  prerender: boolean;
}

export const PUBLIC_PAGES: readonly PublicPage[] = [
  {
    path: "/",
    prerender: true,
    summary:
      "What Rooted Russian is and how it teaches Russian vocabulary. Start learning without an account.",
    title: "Rooted Russian",
    updated: "2026-10-17",
  },
  {
    path: "/how-it-works",
    prerender: true,
    summary:
      "How the app teaches: the most common words first, grouped by root, with stress and audio, on an FSRS schedule. Why vocabulary comes before grammar.",
    title: "How Rooted Russian works",
    updated: "2026-10-17",
  },
  {
    path: "/faq",
    prerender: true,
    summary:
      "Questions and answers: price, Premium, devices, audio, offline use, the alphabet, and whether it's a complete course.",
    title: "Questions and answers",
    updated: "2026-10-17",
  },
  {
    path: "/compare",
    prerender: true,
    summary:
      "Rooted Russian side by side with Anki, Duolingo, Memrise, Clozemaster and OpenRussian, with sources.",
    title: "Comparisons",
    updated: "2026-10-17",
  },
  {
    path: "/compare/anki",
    prerender: true,
    summary:
      "Anki is a flashcard engine you fill yourself; Rooted Russian is ready-made Russian vocabulary on FSRS. Anki wins on custom cards and offline use.",
    title: "Rooted Russian vs Anki",
    updated: "2026-10-17",
  },
  {
    path: "/compare/duolingo",
    prerender: true,
    summary:
      "Duolingo is a complete course of short lessons; Rooted Russian teaches the vocabulary, most common words first, with stress and no hearts or ads.",
    title: "Rooted Russian vs Duolingo",
    updated: "2026-10-17",
  },
  {
    path: "/compare/memrise",
    prerender: true,
    summary:
      "Memrise teaches by topic with native speaker videos; Rooted Russian teaches by frequency with stress, roots and FSRS.",
    title: "Rooted Russian vs Memrise",
    updated: "2026-10-17",
  },
  {
    path: "/compare/clozemaster",
    prerender: true,
    summary:
      "Clozemaster drills known words in sentences; Rooted Russian builds the first few thousand words.",
    title: "Rooted Russian vs Clozemaster",
    updated: "2026-10-17",
  },
  {
    path: "/compare/openrussian",
    prerender: true,
    summary:
      "OpenRussian is a dictionary for looking words up; Rooted Russian is a study plan for learning the most common ones.",
    title: "Rooted Russian vs OpenRussian",
    updated: "2026-10-17",
  },
  {
    path: "/best-russian-vocabulary-apps",
    prerender: true,
    summary:
      "Six apps for Russian vocabulary and what each is best for, with prices.",
    title: "The best apps for learning Russian vocabulary in 2026",
    updated: "2026-10-17",
  },
  {
    path: "/alternatives/duolingo",
    prerender: true,
    summary:
      "Five alternatives for learners who want more Russian words than Duolingo gives them.",
    title: "Duolingo alternatives for learning Russian",
    updated: "2026-10-17",
  },
  {
    path: "/sources",
    prerender: false,
    summary:
      "Where the words, meanings, roots, frequencies and example sentences come from, and their licences.",
    title: "Sources and licences",
    updated: "2026-10-17",
  },
  {
    path: "/privacy",
    prerender: true,
    summary:
      "What Rooted Russian stores about you, why, who processes it, and how to delete it.",
    title: "Privacy",
    updated: "2026-10-17",
  },
  {
    path: "/terms",
    prerender: true,
    summary:
      "The terms for using Rooted Russian: your account, fair use, the word content and Premium.",
    title: "Terms",
    updated: "2026-10-17",
  },
];
