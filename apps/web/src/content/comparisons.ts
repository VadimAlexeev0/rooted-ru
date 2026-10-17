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

/** A complaint learners raise about the other app, and our answer. */
export interface Complaint {
  title: string;
  detail: string;
  /** How Rooted Russian handles it, or null where it doesn't. */
  ours: string | null;
  sources: { label: string; url: string }[];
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
  /** What learners say about the other app, from forums and reviews. */
  complaints: Complaint[];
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
    complaints: [
      {
        detail:
          "After a missed week, or a burst of new cards, the daily review count can climb into the hundreds. Anki’s forums have long threads about burnout from it.",
        ours: "A round is always 10, 20 or 40 cards. After a break, the words you’re most likely to have forgotten come first, and the app adds fewer new words while your recall is low.",
        sources: [
          {
            label: "Anki forums: 1,671 reviews, burnout",
            url: "https://forums.ankiweb.net/t/1671-reviews-burnout-please-help/7502",
          },
          {
            label: "Anki forums: too many learning cards at once",
            url: "https://forums.ankiweb.net/t/too-many-learning-cards-at-once/38017",
          },
        ],
        title: "The review pile gets out of hand",
      },
      {
        detail:
          "There are hundreds of shared Russian decks made by other learners. Quality varies, and audio or images are sometimes missing.",
        ours: "One curated set of about 5,000 words, the same for everyone, with a stress mark and audio on every word.",
        sources: [
          {
            label: "Trans-Siberian: Anki for learning Russian",
            url: "https://www.trans-siberian.co.uk/blog/anki-leanguage-learning-app/",
          },
          {
            label: "Anki FAQ: shared deck missing images or audio",
            url: "https://docs.ankiweb.net/faqs/a-shared-deck-is-not-showing-images-or-playing-audio.md",
          },
        ],
        title: "Shared decks are uneven",
      },
      {
        detail:
          "A stressed letter is stored as two characters, so type-in answers with stress marks can fail to match.",
        ours: "Typed answers (a Premium feature) ignore stress marks and treat е and ё alike, so you never have to type an accent.",
        sources: [
          {
            label: "Anki forums: Russian accents in type-in answers",
            url: "https://forums.ankiweb.net/t/russian-accents-type-in-the-answer-error/46629",
          },
        ],
        title: "Stress marks break typed answers",
      },
      {
        detail:
          "Switching to FSRS and choosing a desired retention can change the workload sharply, and it isn’t obvious which setting to pick.",
        ours: "FSRS is on for everyone, aiming at 90% recall. You can move it between 80% and 95% in settings, explained in one line.",
        sources: [
          {
            label: "Anki forums: workload after switching to FSRS",
            url: "https://forums.ankiweb.net/t/since-switching-to-fsrs-workload-has-gone-up-dramatically/56350",
          },
        ],
        title: "FSRS settings are hard to get right",
      },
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
    complaints: [
      {
        detail:
          "In 2025 Duolingo replaced hearts with energy that drains on every exercise, which can cap free practice at a few lessons a day. A petition against it gathered almost 3,000 signatures.",
        ours: "No hearts, energy or ads. Reviews and new words are free and unlimited.",
        sources: [
          {
            label: "Change.org: Duolingo hearts, not energy",
            url: "https://www.change.org/p/duolingo-hearts-not-energy",
          },
          {
            label: "Duolingo wiki: Energy",
            url: "https://duolingo.fandom.com/wiki/Energy",
          },
        ],
        title: "Energy limits free practice",
      },
      {
        detail:
          "Reviews and learner threads report finishing the Russian course at around A1 to A2, still unable to follow native speech or hold a conversation.",
        ours: "Usually the gap is vocabulary. Rooted Russian teaches about 5,000 of the most common words. It doesn’t teach speaking or listening, so it fills the vocabulary gap, not all of it.",
        sources: [
          {
            label: "Kaiwa: Duolingo Russian vs real speaking (2026)",
            url: "https://trykaiwa.com/blog/russian-duolingo-vs-real-speaking-2026",
          },
          {
            label: "Clozemaster: Duolingo Russian review",
            url: "https://www.clozemaster.com/blog/?p=7920",
          },
        ],
        title: "Learners stall around A1 to A2",
      },
      {
        detail:
          "Learners say the six cases are taught by trial and error, with answers marked wrong but little explanation of why.",
        ours: null,
        sources: [
          {
            label: "LingoDeer: Duolingo Russian review",
            url: "https://blog.lingodeer.com/duolingo-russian-review/",
          },
        ],
        title: "Grammar is under-explained",
      },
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
      stress: {
        value: "Not shown in the Russian course (checked October 2026)",
        winner: "us",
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
    complaints: [
      {
        detail:
          "PCMag cut its rating, removed its Editors’ Choice award and called the price of Pro too high. Some reviewers regret buying Lifetime.",
        ours: `Reviews and new words are free. Premium is ${PLANS.monthly.price} a month or ${PLANS.yearly.price} a year, and you keep every word if you stop paying.`,
        sources: [
          {
            label: "PCMag review of Memrise",
            url: "https://tech.yahoo.com/articles/memrise-163556467.html",
          },
          {
            label: "Memrise on Trustpilot",
            url: "https://es.trustpilot.com/review/www.memrise.com",
          },
        ],
        title: "Pro feels expensive",
      },
      {
        detail:
          "In 2024 Memrise moved user-made community courses out of the app and couldn’t carry user-made lists over to the new version.",
        ours: "Rooted Russian has no user-made courses: one curated set of words, the same for everyone.",
        sources: [
          {
            label: "Memrise CEO: changes to Memrise",
            url: "https://memrise.com/blog/changes-to-memrise-update-from-our-ceo",
          },
          {
            label: "Memrise: community courses",
            url: "https://explore.memrise.com/community-courses",
          },
        ],
        title: "Community courses left the app",
      },
      {
        detail:
          "The new app has no offline mode, because its AI features need a live connection.",
        ours: null,
        sources: [
          {
            label: "Memrise CEO: changes to Memrise",
            url: "https://memrise.com/blog/changes-to-memrise-update-from-our-ceo",
          },
        ],
        title: "No offline mode",
      },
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
    complaints: [
      {
        detail:
          "Russian learners report stress on the wrong syllable, stress missing on key words and ё written as е. Clozemaster staff said the stress marks were machine-generated and still had errors.",
        ours: "Every word you study shows its stress mark, taken from Wiktionary, with ё where Russian uses it. Its audio is generated from that stress-marked text.",
        sources: [
          {
            label:
              "Clozemaster forum: Russian pronunciation is broken (2024–2026)",
            url: "https://forum.clozemaster.com/t/how-russian-from-english-pronunciation-is-broken-and-how-to-fix-it/55961",
          },
          {
            label: "Clozemaster forum: audio errors in Russian",
            url: "https://forum.clozemaster.com/t/audio-rife-with-errors-needs-a-native-speaker-to-check-each-sentence/14336",
          },
        ],
        title: "Russian stress is wrong or missing",
      },
      {
        detail:
          "Reviewers say Clozemaster assumes you already know a fair amount of the language, and suggest beginners start elsewhere.",
        ours: "Words come most common first, from your very first word. There’s an alphabet primer, and the app works out your level from your answers.",
        sources: [
          {
            label: "The Language Closet: Clozemaster review (2024)",
            url: "https://thelanguagecloset.com/2024/01/06/its-time-for-a-new-review-clozemaster/",
          },
          {
            label: "Mezzo Guild: Clozemaster review",
            url: "https://www.mezzoguild.com/clozemaster-review/",
          },
        ],
        title: "Too hard for beginners",
      },
      {
        detail:
          "Free accounts are limited to 30 sentences a day, which learners noticed when the limit arrived in 2022.",
        ours: "No daily limit on reviews or new words, on the free plan.",
        sources: [
          {
            label: "Clozemaster forum: 30 sentence limit per day",
            url: "https://forum.clozemaster.com/t/30-sentence-limit-per-day/28602",
          },
        ],
        title: "30 sentences a day on the free plan",
      },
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
    complaints: [],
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
