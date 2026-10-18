import { PLANS, TRIAL_DAYS } from "@rooted-ru/client/billing/plans";

import { APPS_LIVE } from "@/lib/store-links";
import type { FaqItem } from "@/lib/structured-data";

// The public FAQ (/faq). Written to be quoted: each answer opens with the
// plain answer, then the reason.

const PRICES = `${PLANS.monthly.price} a month or ${PLANS.yearly.price} a year`;

export const WORDS_FIRST: FaqItem = {
  answer: [
    "Vocabulary. It is the foundation of any language, and early on it matters more than grammar.",
    "Get an ending wrong and you sound a little funny, but people still understand you. Without the word, there’s nothing to say. Grammar makes what you say correct; vocabulary is what lets you say it at all.",
  ],
  question: "Should I learn Russian grammar or vocabulary first?",
};

export const NOT_A_COURSE: FaqItem = {
  answer: [
    "No. Rooted Russian is the vocabulary part of learning Russian. It doesn’t teach grammar or conversation.",
    "It does one job: getting the words that Russians use most into your long-term memory, and keeping them there.",
  ],
  question: "Is Rooted Russian a complete Russian course?",
};

export const FAQ: readonly FaqItem[] = [
  WORDS_FIRST,
  NOT_A_COURSE,
  {
    answer: [
      "It helps, but you don’t need it on day one. Every word shows its stress mark and has audio, and the app includes an alphabet primer: all 33 letters in six short lessons.",
      "Most learners can sound out Cyrillic within their first week.",
    ],
    question: "Do I need to know the Cyrillic alphabet?",
  },
  {
    answer: [
      "About 5,000 of the most common Russian words, taught in order of how often Russians use them.",
      "There’s no placement test. The app works out your level from your answers and shows it as roughly how many of the most common words you know, such as “You know roughly the top 1,500 words”. New words come from just beyond that point.",
    ],
    question: "How many words does Rooted Russian teach, and at what level?",
  },
  {
    answer: [
      `Studying is free: unlimited reviews, unlimited new words, search, word detail and audio. Premium is ${PRICES}, with a ${TRIAL_DAYS}-day free trial.`,
      "Core study is never paywalled. If you stop paying, you keep every word you learned and can keep studying.",
    ],
    question: "How much does Rooted Russian cost?",
  },
  {
    answer: [
      "Every Explore set (the free plan has six starter sets), practice games such as Match, and typing and listening practice. Reviews and new words are the same on both plans.",
    ],
    question: "What does Premium add?",
  },
  {
    answer: [
      APPS_LIVE
        ? "The web, iPhone and Android. Sign in on each and your words and schedule stay in step."
        : "Any modern browser, on a phone or a computer. The iPhone and Android apps are on their way, and your words and schedule will carry over to them.",
    ],
    question: "Which devices does Rooted Russian work on?",
  },
  {
    answer: [
      "Yes. Every word has audio in a natural AI voice, generated from stress-marked text so the stress lands in the right place, with clear pronunciation.",
    ],
    question: "Does every word have audio?",
  },
  {
    answer: [
      "Not yet. Reviews need an internet connection, because your schedule is kept on the server so every device stays in step.",
    ],
    question: "Does Rooted Russian work offline?",
  },
  {
    answer: [
      "No. The words, meanings, stress and example sentences are prepared for you, so there are no decks to build or settings to tune. If you want to make your own flashcards, a tool like Anki suits that better.",
    ],
    question: "Can I add my own words or decks?",
  },
  {
    answer: [
      "With FSRS, a modern spaced repetition algorithm. Each word comes back just before you’d likely forget it, and the gaps grow as the word gets stronger.",
      "You never rate yourself on a scale. You say whether you remembered, pick the right meaning, or type the word, and the app turns that into the rating. Every word shows its stage: Learning, Growing, Solid or Rooted.",
    ],
    question: "How does Rooted Russian decide when to review a word?",
  },
  {
    answer: [
      "Yes, a free one. It takes an email and a password, and it keeps your words and schedule safe and in step on every device. Your first round starts straight after.",
    ],
    question: "Do I need an account to start?",
  },
  {
    answer: [
      "Words, forms and meanings come from Wiktionary contributors, frequencies from a Russian frequency list, and example sentences from Tatoeba contributors. The sources page lists each one and its licence.",
    ],
    question: "Where do the words and sentences come from?",
  },
];
