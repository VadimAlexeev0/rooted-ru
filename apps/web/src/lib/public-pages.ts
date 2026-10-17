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
