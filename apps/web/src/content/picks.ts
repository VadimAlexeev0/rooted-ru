import { PLANS } from "@rooted-ru/client/billing/plans";

// The apps on the roundup (/best-russian-vocabulary-apps) and the Duolingo
// alternatives page. Facts match content/comparisons.ts and its sources.

export interface Pick {
  name: string;
  /** "Best for …" */
  bestFor: string;
  summary: string;
  price: string;
  /** Its /compare/$slug page; Rooted Russian has none. */
  compare?: string;
  url: string;
}

export const PICKS: readonly Pick[] = [
  {
    bestFor: "the most common words, with nothing to set up",
    name: "Rooted Russian",
    price: `Free. Premium ${PLANS.monthly.price} a month or ${PLANS.yearly.price} a year`,
    summary:
      "About 5,000 of the most common Russian words in frequency order, each with its stress mark, audio and root family, on an FSRS spaced repetition schedule. Vocabulary only: no grammar lessons, and reviews need a connection.",
    url: "https://rootedrussian.com/",
  },
  {
    bestFor: "making your own flashcards",
    compare: "anki",
    name: "Anki",
    price: "Free on computers and Android; £24.99 once on iPhone",
    summary:
      "A flashcard engine for any subject, with FSRS available. It has no Russian built in: you import a shared deck or make your own, so stress marks and audio depend on the deck. Works offline.",
    url: "https://apps.ankiweb.net",
  },
  {
    bestFor: "a complete beginner course",
    compare: "duolingo",
    name: "Duolingo",
    price: "Free with ads; Super is a paid subscription",
    summary:
      "Short lessons of sentences, listening and speaking, with grammar shown through examples and a game around it. Free play is limited by hearts or energy.",
    url: "https://www.duolingo.com/course/ru/en/Learn-Russian",
  },
  {
    bestFor: "native speaker videos and topic lessons",
    compare: "memrise",
    name: "Memrise",
    price: "Free plan; Pro from £18.99 a month on the UK App Store",
    summary:
      "800+ lessons by topic, 6,000+ words, 600+ videos of native speakers and AI conversation practice. Reviews follow fixed steps from four hours to six months.",
    url: "https://www.memrise.com/learn-russian",
  },
  {
    bestFor: "meeting known words in thousands of sentences",
    compare: "clozemaster",
    name: "Clozemaster",
    price: "Free up to 30 sentences a day; Pro for unlimited",
    summary:
      "Fill-in-the-blank practice with real sentences from Tatoeba. Best once you know the core words; audio is text-to-speech.",
    url: "https://www.clozemaster.com/l/rus-eng/collections/50-000-most-common-67effc73-36f7-41f5-807f-683152fdd82c",
  },
  {
    bestFor: "looking words up",
    compare: "openrussian",
    name: "OpenRussian",
    price: "Free on the web; Pro account in the iPhone app",
    summary:
      "A free dictionary with stress, word forms, example sentences and volunteer recordings. A place to look words up rather than a study plan.",
    url: "https://en.openrussian.org/",
  },
];
