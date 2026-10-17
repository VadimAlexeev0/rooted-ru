import { PLANS } from "@rooted-ru/client/billing/plans";

import { WORDS_FIRST } from "@/content/faq";
import type { FaqItem } from "@/lib/structured-data";

// The comparison pages (/compare/$slug). Every claim about another app
// links a source in `sources`, checked on `checked`. Recheck them each
// quarter: prices and features move.

export type RowKey =
  | "price"
  | "freeLimits"
  | "platforms"
  | "teaches"
  | "content"
  | "stress"
  | "audio"
  | "schedule"
  | "roots"
  | "grammar"
  | "offline"
  | "custom";

/** Table order: what most people ask first, first. */
export const ROW_ORDER: readonly RowKey[] = [
  "price",
  "freeLimits",
  "platforms",
  "teaches",
  "content",
  "stress",
  "audio",
  "schedule",
  "roots",
  "grammar",
  "offline",
  "custom",
];

export const ROW_LABELS: Record<RowKey, string> = {
  audio: "Audio",
  content: "Content",
  custom: "Your own words",
  freeLimits: "Free plan limits",
  grammar: "Grammar",
  offline: "Offline",
  platforms: "Devices",
  price: "Price",
  roots: "Root families",
  schedule: "Review schedule",
  stress: "Stress marks",
  teaches: "What it teaches",
};

/** Rooted Russian's side of every table. */
export const OURS: Record<RowKey, string> = {
  audio: "Every word, in a natural AI voice with correct stress",
  content: "Ready-made, in order of how often Russians use each word",
  custom: "No: the content is prepared for you",
  freeLimits: "None on reviews or new words",
  grammar: "Not taught",
  offline: "Needs a connection",
  platforms: "Web, iPhone, Android",
  price: `Free. Premium ${PLANS.monthly.price} a month or ${PLANS.yearly.price} a year`,
  roots: "Shown for every new word",
  schedule: "FSRS, adjusted to you automatically",
  stress: "On every word",
  teaches: "Vocabulary: about 5,000 of the most common words",
};

export interface Row {
  value: string;
  /** Which side is better on this row, when one clearly is. */
  winner?: "us" | "them";
}

export interface Comparison {
  slug: string;
  name: string;
  /** Page title and h1. */
  title: string;
  description: string;
  /** The short answer, first on the page. */
  verdict: string[];
  rows: Partial<Record<RowKey, Row>>;
  chooseThem: string[];
  chooseUs: string[];
  faq: FaqItem[];
  sources: { label: string; url: string }[];
  /** When the facts about the other app were last checked (YYYY-MM-DD). */
  checked: string;
}

export const COMPARISONS: readonly Comparison[] = [
  {
    checked: "2026-10-17",
    chooseThem: [
      "You want to make your own cards, or change how cards look and behave.",
      "You study offline a lot.",
      "You learn more than Russian, and want one app for all of it.",
      "You enjoy tuning settings and add-ons.",
    ],
    chooseUs: [
      "You want the most common Russian words ready to study today, with nothing to download, import or set up.",
      "You want stress marks and audio on every word, done the same way throughout.",
      "You want new words linked to ones you know through their roots.",
      "You want FSRS scheduling without touching a settings page.",
    ],
    description:
      "Anki is a flashcard engine you fill yourself; Rooted Russian is a ready-made Russian vocabulary course on an FSRS schedule. Price, content, stress, audio and offline use compared.",
    faq: [
      {
        answer: [
          "Yes. Anki has supported FSRS since version 23.10; you turn it on in the deck options. Rooted Russian uses FSRS for everyone, with no settings to change.",
        ],
        question: "Do Anki and Rooted Russian use the same algorithm?",
      },
      {
        answer: [
          "Anki doesn’t come with Russian. You import a shared deck made by another learner, such as one of the Russian Core 5000 decks, or make your own. What each deck includes, such as stress marks and audio, depends on who made it.",
        ],
        question: "Does Anki have a Russian course?",
      },
      {
        answer: [
          "Not in Rooted Russian. The words are prepared for you. If you want to write your own cards, Anki is the better tool.",
        ],
        question: "Can I add my own cards?",
      },
    ],
    name: "Anki",
    rows: {
      audio: { value: "Depends on the deck you import" },
      content: {
        value: "None built in. You import a shared deck or make your own",
        winner: "us",
      },
      custom: {
        value: "Yes: your own cards, templates and add-ons",
        winner: "them",
      },
      grammar: { value: "Only what you put on your cards" },
      offline: {
        value: "Yes, and syncs when you’re back online",
        winner: "them",
      },
      platforms: {
        value: "Windows, Mac, Linux, iPhone, Android, plus AnkiWeb for sync",
      },
      price: {
        value:
          "Free on computers and Android. AnkiMobile for iPhone is £24.99, once",
      },
      roots: { value: "Not built in", winner: "us" },
      schedule: {
        value: "SM-2, or FSRS once you turn it on in the deck options",
      },
      stress: { value: "Depends on the deck you import", winner: "us" },
      teaches: { value: "Whatever your deck contains" },
    },
    slug: "anki",
    sources: [
      { label: "Anki downloads and prices", url: "https://apps.ankiweb.net" },
      {
        label: "AnkiMobile on the UK App Store",
        url: "https://apps.apple.com/gb/app/ankimobile-flashcards/id373493387",
      },
      {
        label: "Anki manual: deck options and FSRS",
        url: "https://docs.ankiweb.net/deck-options.html",
      },
      {
        label: "Anki 23.10 release notes (FSRS)",
        url: "https://changes.ankiweb.net/changes/23.10.html",
      },
      {
        label: "Anki manual: studying and answer buttons",
        url: "https://docs.ankiweb.net/studying.html",
      },
      {
        label: "Anki manual: shared decks",
        url: "https://docs.ankiweb.net/getting-started.html",
      },
      {
        label: "Example shared deck: Russian Core 5000",
        url: "https://ankiweb.net/shared/info/613414639",
      },
    ],
    title: "Rooted Russian vs Anki for Russian vocabulary",
    verdict: [
      "Anki is a flashcard engine: it schedules whatever cards you give it, for any subject. Rooted Russian is built for one job: about 5,000 of the most common Russian words, ready to study, with stress marks, audio and root families on every word, on the same FSRS scheduling Anki offers.",
      "Choose Anki if you want to make your own cards or study offline. Choose Rooted Russian if you want the words prepared for you and nothing to set up.",
    ],
  },
  {
    checked: "2026-10-17",
    chooseThem: [
      "You want a complete course with lessons, sentences, listening and speaking practice.",
      "You enjoy a game with streaks, leagues and a lesson path.",
      "You want grammar shown through example sentences.",
    ],
    chooseUs: [
      "You want to build a large Russian vocabulary quickly, most common words first.",
      "You want stress marks on every word, and audio where the stress is right.",
      "You want to study without ads, hearts or energy getting in the way.",
      "You want to see exactly how strong each word is.",
    ],
    description:
      "Duolingo is a full course of short lessons; Rooted Russian is a vocabulary app that teaches the 5,000 most common Russian words with stress, audio and spaced repetition. Compared on price, method and limits.",
    faq: [
      {
        answer: [
          "No. Rooted Russian teaches vocabulary, not grammar or conversation. Duolingo is a course that covers more ground with sentences, listening and speaking exercises.",
        ],
        question: "Does Rooted Russian replace Duolingo?",
      },
      {
        answer: [
          `Duolingo’s paid plan, Super, removes ads, lifts the limit on mistakes and adds practice of your past mistakes; Duolingo lists its current price in the app. Rooted Russian’s reviews and new words are free with no limits, and Premium is ${PLANS.monthly.price} a month or ${PLANS.yearly.price} a year.`,
        ],
        question: "Which costs less?",
      },
      WORDS_FIRST,
    ],
    name: "Duolingo",
    rows: {
      content: { value: "A ready-made course of short lessons" },
      custom: { value: "No" },
      freeLimits: {
        value: "Ads, and hearts or energy that limit how much you can do",
        winner: "us",
      },
      grammar: { value: "Taught through example sentences", winner: "them" },
      platforms: { value: "Web, iPhone, Android" },
      price: { value: "Free with ads. Super is a paid subscription" },
      roots: { value: "Not a feature", winner: "us" },
      schedule: {
        value: "A lesson path, with practice sessions for review",
      },
      teaches: {
        value: "A full course: words, sentences, listening and speaking",
        winner: "them",
      },
    },
    slug: "duolingo",
    sources: [
      {
        label: "Duolingo Help: Super Duolingo",
        url: "https://www.duolingo.com/help/super-duolingo",
      },
      {
        label: "Duolingo Russian course",
        url: "https://www.duolingo.com/course/ru/en/Learn-Russian",
      },
    ],
    title: "Rooted Russian vs Duolingo for learning Russian",
    verdict: [
      "Duolingo teaches you sentences. Rooted Russian teaches you the words those sentences are made of, most common first, with stress marks and audio on every word and a review schedule that adapts to you.",
      "Choose Duolingo if you want a complete course with grammar, listening and speaking. Choose Rooted Russian if vocabulary is what’s holding you back: it’s the vocabulary part of Russian, not a complete course.",
    ],
  },
  {
    checked: "2026-10-17",
    chooseThem: [
      "You want videos of native speakers saying everyday phrases.",
      "You want to practise conversation with an AI tutor.",
      "You prefer lessons by topic, like travel, work or shopping.",
    ],
    chooseUs: [
      "You want words in order of how often Russians use them, rather than by topic.",
      "You want stress marks on every word and root families shown as you learn.",
      "You want reviews scheduled by FSRS, which adapts to how well you know each word.",
      "You want unlimited free study, with paid extras that cost less.",
    ],
    description:
      "Memrise teaches Russian through topic lessons, native speaker videos and AI conversation; Rooted Russian teaches the most common 5,000 words with stress, roots and FSRS. Price, method and features compared.",
    faq: [
      {
        answer: [
          "Memrise uses fixed review steps, from four hours up to six months. Rooted Russian uses FSRS, which predicts when you’re about to forget each word and adapts the gap to you.",
        ],
        question: "How do the review schedules differ?",
      },
      {
        answer: [
          `Memrise Pro on the UK App Store is listed at £18.99 a month, £61.99 a year or £249.99 for life. Rooted Russian Premium is ${PLANS.monthly.price} a month or ${PLANS.yearly.price} a year, and reviews and new words are free without it.`,
        ],
        question: "Which costs less?",
      },
    ],
    name: "Memrise",
    rows: {
      audio: {
        value: "Words pronounced by native speakers, plus 600+ videos",
        winner: "them",
      },
      content: {
        value: "800+ lessons by topic, 6,000+ words",
      },
      custom: {
        value: "Community word lists; your own words with Pro",
        winner: "them",
      },
      freeLimits: {
        value: "Limited lessons, videos and conversations, with ads",
        winner: "us",
      },
      offline: { value: "Offline mode has been retired" },
      platforms: { value: "Web, iPhone, Android" },
      price: {
        value:
          "Free plan. Pro is £18.99 a month, £61.99 a year or £249.99 for life (UK App Store)",
        winner: "us",
      },
      roots: { value: "Not a feature", winner: "us" },
      schedule: {
        value: "Fixed steps, from 4 hours to 6 months",
        winner: "us",
      },
      teaches: {
        value: "Phrases and words by topic, with AI conversation practice",
      },
    },
    slug: "memrise",
    sources: [
      {
        label: "Memrise Russian course",
        url: "https://www.memrise.com/learn-russian",
      },
      {
        label: "Memrise Help (review schedule, offline, plans)",
        url: "https://explore.memrise.com/help",
      },
      {
        label: "Memrise community courses",
        url: "https://explore.memrise.com/community-courses",
      },
      {
        label: "Memrise on the UK App Store (in-app prices)",
        url: "https://apps.apple.com/gb/app/memrise-language-learning/id635966718",
      },
    ],
    title: "Rooted Russian vs Memrise for Russian vocabulary",
    verdict: [
      "Memrise teaches Russian by topic, with videos of native speakers and AI conversation practice. Rooted Russian teaches the 5,000 most common words in frequency order, with stress marks and root families, and schedules reviews with FSRS.",
      "Choose Memrise if you want native speaker videos and topic lessons. Choose Rooted Russian if you want the most useful words first, unlimited free study and a schedule that adapts to you.",
    ],
  },
  {
    checked: "2026-10-17",
    chooseThem: [
      "You already know the core words and want to meet them in thousands of real sentences.",
      "You like fill-in-the-blank practice and reading in context.",
      "You want offline practice on your phone (with Pro).",
    ],
    chooseUs: [
      "You’re building your first few thousand words.",
      "You want stress marks and stress-correct audio on every word.",
      "You want reviews timed to your memory rather than fixed gaps.",
      "You want unlimited free study, not 30 sentences a day.",
    ],
    description:
      "Clozemaster drills words in fill-in-the-blank sentences; Rooted Russian teaches the 5,000 most common words with stress, audio and FSRS. Which fits which stage of learning Russian.",
    faq: [
      {
        answer: [
          "Rooted Russian first, to learn the most common words with their stress. Clozemaster suits learners who already know the core words and want to see them in many sentences.",
        ],
        question: "Should I start with Clozemaster or Rooted Russian?",
      },
      {
        answer: [
          "The free plan allows up to 30 sentences a day. Rooted Russian has no daily limit on reviews or new words.",
        ],
        question: "Does Clozemaster have a free plan?",
      },
    ],
    name: "Clozemaster",
    rows: {
      audio: {
        value: "Text-to-speech from your device or browser",
        winner: "us",
      },
      content: {
        value:
          "Tatoeba sentences, e.g. 9,994 in its 50,000 Most Common collection",
      },
      freeLimits: { value: "Up to 30 sentences a day", winner: "us" },
      offline: { value: "With Pro, in the mobile app", winner: "them" },
      platforms: { value: "Web, iPhone, Android" },
      price: { value: "Free up to 30 sentences a day. Pro monthly or yearly" },
      schedule: {
        value: "Fixed steps: 1, 10, 30 and 180 days (adjustable with Pro)",
        winner: "us",
      },
      teaches: {
        value: "Words in context: fill in the missing word in a sentence",
      },
    },
    slug: "clozemaster",
    sources: [
      { label: "Clozemaster Pro", url: "https://www.clozemaster.com/pro" },
      { label: "Clozemaster FAQ", url: "https://www.clozemaster.com/faq" },
      {
        label: "Clozemaster Russian: 50,000 Most Common",
        url: "https://www.clozemaster.com/l/rus-eng/collections/50-000-most-common-67effc73-36f7-41f5-807f-683152fdd82c",
      },
    ],
    title: "Rooted Russian vs Clozemaster for Russian",
    verdict: [
      "Clozemaster drills words in context: you fill the missing word into real sentences. Rooted Russian teaches the words themselves, most common first, with stress marks, audio and root families, on an FSRS schedule.",
      "Choose Rooted Russian to build your first few thousand words. Choose Clozemaster once you know them and want to meet them in thousands of sentences.",
    ],
  },
  {
    checked: "2026-10-17",
    chooseThem: [
      "You want to look up any Russian word and see all its forms.",
      "You want declension and conjugation for every word.",
      "You want recordings made by people rather than an AI voice.",
    ],
    chooseUs: [
      "You want a daily study plan that decides which words to learn and when to review them.",
      "You want words linked to ones you know through their roots.",
    ],
    description:
      "OpenRussian is a free Russian dictionary with stress, word forms and recordings; Rooted Russian is a study app that teaches the most common 5,000 words on an FSRS schedule. Looking up words versus learning them.",
    faq: [
      {
        answer: [
          "Yes. OpenRussian is a dictionary for looking words up; Rooted Russian is a study plan for learning the most common ones. Both mark stress on every word.",
        ],
        question: "Are OpenRussian and Rooted Russian different kinds of tool?",
      },
    ],
    name: "OpenRussian",
    rows: {
      audio: {
        value: "Recordings by volunteers from the Shtooka project",
        winner: "them",
      },
      content: {
        value: "A dictionary of about 32,000 words, with levels from A1 to C2",
      },
      custom: { value: "Save any word to your own list", winner: "them" },
      grammar: {
        value: "Word forms: declension and conjugation",
        winner: "them",
      },
      platforms: { value: "Web and iPhone" },
      price: {
        value: "Free on the web. The iPhone app sells a Pro account",
      },
      schedule: {
        value: "Practice for saved words; no adaptive schedule described",
        winner: "us",
      },
      stress: { value: "On every word" },
      teaches: {
        value: "A dictionary: meanings, forms and example sentences",
      },
    },
    slug: "openrussian",
    sources: [
      { label: "OpenRussian", url: "https://en.openrussian.org/" },
      { label: "About OpenRussian", url: "https://en.openrussian.org/about" },
      {
        label: "OpenRussian on the UK App Store",
        url: "https://apps.apple.com/gb/app/openrussian-russian-dictionary/id6448980686",
      },
    ],
    title: "Rooted Russian vs OpenRussian",
    verdict: [
      "OpenRussian is a free Russian dictionary: look up any word and see its stress, forms, examples and a recording. Rooted Russian is a study app: it chooses the most common words, teaches them with stress and audio, and schedules reviews with FSRS until they stick.",
      "Use OpenRussian to look words up. Use Rooted Russian to learn the ones that matter most.",
    ],
  },
];

export function comparison(slug: string) {
  return COMPARISONS.find((entry) => entry.slug === slug);
}
