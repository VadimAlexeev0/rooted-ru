import type { FaqItem } from "@/lib/structured-data";

// The guides (/learn/$slug): one learner problem each, why it happens, and
// what Rooted Russian does about it, including what it doesn't do. Claims
// about other apps link a source; claims about Rooted Russian match the
// product spec and the code.

export interface Guide {
  slug: string;
  title: string;
  description: string;
  /** The short answer, first on the page. */
  lede: string[];
  sections: { id: string; title: string; paragraphs: string[] }[];
  /** How Rooted Russian handles the problem. */
  solution: string[];
  /** What it doesn't do, said plainly. */
  limits: string;
  faq: FaqItem[];
  /** Related /compare/$slug pages. */
  compare: string[];
  sources?: { label: string; url: string }[];
}

export const GUIDES: readonly Guide[] = [
  {
    compare: ["clozemaster", "anki", "openrussian"],
    description:
      "Russian doesn’t mark stress in writing, but stress changes how a word sounds and sometimes what it means. Why so many apps get it wrong, and how Rooted Russian marks it on every word.",
    faq: [
      {
        answer: [
          "No. Everyday Russian text has no stress marks. They appear in dictionaries, in material for learners, and occasionally to tell apart words spelled the same way, like за́мок (castle) and замо́к (lock).",
        ],
        question: "Do Russians write stress marks?",
      },
      {
        answer: [
          "Learn each word with its stress from the first time you see it, and hear it said with that stress. Guessing later is much harder than learning it once.",
        ],
        question: "How do I learn where the stress goes?",
      },
    ],
    lede: [
      "Russian doesn’t mark stress in normal writing, yet stress decides how a word sounds and sometimes what it means: за́мок is a castle, замо́к is a lock. Many apps leave stress out or place it by machine and get it wrong.",
      "Rooted Russian shows the stress mark on every word you study, keeps ё, and generates each word’s audio from the stress-marked text, so what you see and what you hear agree.",
    ],
    limits:
      "Example sentences are stress-marked where the stress is certain, so a few words in a sentence may be left unmarked. The audio is a natural AI voice, not a recording of a person.",
    sections: [
      {
        id: "why-it-matters",
        paragraphs: [
          "In Russian, only the stressed vowel is said in full. Unstressed о sounds close to а, so молоко́ (milk) sounds like “malako”. Put the stress in the wrong place and the whole word changes shape.",
          "Stress can also change the meaning: му́ка is torment, мука́ is flour. And it moves between forms of the same word: рука́ (hand), but ру́ку (hand, as an object).",
        ],
        title: "Why stress matters",
      },
      {
        id: "why-apps-get-it-wrong",
        paragraphs: [
          "Because ordinary text has no stress marks, an app has to add them. Doing that by machine means guessing, and text-to-speech reading unmarked text guesses too.",
          "Clozemaster’s Russian learners have reported stress on the wrong syllable and ё written as е, and its staff said the stress marks were machine-generated and still had errors. Shared Anki decks vary: some are stress-marked, many don’t say.",
        ],
        title: "Why apps get it wrong",
      },
    ],
    slug: "russian-stress",
    solution: [
      "Every word of more than one syllable shows its stress mark, with the stressed vowel picked out in colour.",
      "Stress comes from Wiktionary, and ё is kept where Russian uses it.",
      "Words spelled the same but stressed differently, like за́мок and замо́к, are separate words with their own meanings.",
      "Each word’s audio is generated from stress-marked text, so the stress lands where the mark is.",
      "Typed answers ignore stress marks, so you never have to type an accent.",
    ],
    sources: [
      {
        label: "Clozemaster forum: Russian pronunciation is broken",
        url: "https://forum.clozemaster.com/t/how-russian-from-english-pronunciation-is-broken-and-how-to-fix-it/55961",
      },
      {
        label: "Example Anki deck that is stress-marked: Russian Core 5000",
        url: "https://ankiweb.net/shared/info/613414639",
      },
    ],
    title: "Russian stress: why it matters and why apps get it wrong",
  },
  {
    compare: ["anki", "clozemaster", "memrise"],
    description:
      "Why spaced repetition reviews pile up after a busy week or too many new words, and how Rooted Russian keeps every round the same size.",
    faq: [
      {
        answer: [
          "Start a round as usual. It’s the same size as always, and the words you’re most likely to have forgotten come first. The app adds fewer new words until your recall recovers.",
        ],
        question: "What happens if I miss a week?",
      },
      {
        answer: [
          "You don’t have to choose. Rooted Russian adds about six new words a round, fewer when you’re forgetting more and up to ten when you’re remembering well.",
        ],
        question: "How many new words should I add a day?",
      },
    ],
    lede: [
      "Review piles happen when new words arrive faster than you can review them, or when you miss a few days and every due card waits for you at once.",
      "Rooted Russian keeps every round the same size, puts the words you’re most likely to have forgotten first, and slows down new words when your recall drops. You never open the app to hundreds of reviews.",
    ],
    limits:
      "It can’t undo forgetting. After a long break some words will drop back to Learning, and the app says so plainly. They come back quickly.",
    sections: [
      {
        id: "why-it-piles-up",
        paragraphs: [
          "Every new word you add brings reviews with it for weeks afterwards. Add new cards faster than you clear them and tomorrow’s pile is bigger than today’s.",
          "Miss a few days and every card that fell due waits for you at once. Anki’s forums have long threads from learners facing four-figure review counts and burning out.",
          "Four-button grading adds to it. In Anki’s older scheduler, pressing Hard too often keeps shrinking a card’s intervals, a trap learners call ease hell.",
        ],
        title: "Why the pile grows",
      },
    ],
    slug: "too-many-reviews",
    solution: [
      "A round is always 10, 20 or 40 cards, your choice. Due reviews come first, then new words.",
      "Overdue words come in order of how likely you are to have forgotten them, so a short round after a break does the most good.",
      "About six new words a round, scaling down to two when your recall falls below 80% and up to ten above 92%.",
      "Leave mid-round and your answers are saved. An unfinished round can be picked up until the end of the day.",
      "Two buttons, Forgot and Remembered, scheduled by FSRS. There’s no Hard button to fall into a trap with.",
      "Your streak forgives one missed day a week, so a bad day doesn’t erase months.",
    ],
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
    title: "Too many reviews? Why spaced repetition piles up",
  },
  {
    compare: ["duolingo", "memrise"],
    description:
      "Many learners finish or stall in Duolingo’s Russian course and still can’t follow real Russian. Usually the missing piece is vocabulary. Here’s how to fill it.",
    faq: [
      {
        answer: [
          "Not necessarily. Duolingo is a course with grammar, listening and speaking. Rooted Russian is the vocabulary part of Russian, not a complete course.",
        ],
        question: "Should I stop using Duolingo?",
      },
      {
        answer: [
          "No. The app works out your level from your answers, and every new word has an “I know this” button, so words you already know take seconds.",
        ],
        question: "Will I have to relearn words I already know?",
      },
    ],
    lede: [
      "Many learners finish Duolingo’s Russian course, or stall partway, and still can’t follow real Russian. Usually the missing piece is vocabulary: you can’t understand a sentence if you don’t know its words.",
      "Rooted Russian teaches about 5,000 of the most common Russian words, most common first, with stress and audio, starting from just beyond what you already know.",
    ],
    limits:
      "Rooted Russian doesn’t teach grammar, listening at speed or conversation. It fills the vocabulary gap, not every gap.",
    sections: [
      {
        id: "why-learners-stall",
        paragraphs: [
          "Reviews and learner threads describe finishing Duolingo’s Russian course at around A1 to A2: able to read simple sentences, but lost when a native speaker talks.",
          "A course teaches a limited set of words through its sentences. Real Russian uses thousands more, and every unknown word in a sentence is a gap you can’t think around.",
        ],
        title: "Why learners stall",
      },
      {
        id: "vocabulary-first",
        paragraphs: [
          "Vocabulary is the foundation of any language, and early on it matters more than grammar. Get an ending wrong and you sound a little funny, but people still understand you. Without the word, there’s nothing to say.",
        ],
        title: "Why vocabulary is the bottleneck",
      },
    ],
    slug: "stuck-after-duolingo",
    solution: [
      "About 5,000 of the most common Russian words, in order of how often Russians use them.",
      "No placement test: your level comes from your answers, and new words start just beyond it.",
      "Every word shows its stress and has audio, so you learn how it sounds, not just how it looks.",
      "New words appear next to the words that share their root, so each one makes the next easier.",
      "Reviews and new words are free, with no hearts, energy or ads.",
    ],
    sources: [
      {
        label: "Kaiwa: Duolingo Russian vs real speaking (2026)",
        url: "https://trykaiwa.com/blog/russian-duolingo-vs-real-speaking-2026",
      },
      {
        label: "LingoDeer: Duolingo Russian review",
        url: "https://blog.lingodeer.com/duolingo-russian-review/",
      },
    ],
    title: "Stuck after Duolingo Russian? It’s probably vocabulary",
  },
  {
    compare: ["memrise", "clozemaster"],
    description:
      "Learn the most common Russian words first. Why frequency beats topic lists, what a good frequency list leaves out, and how Rooted Russian builds its 5,000 words.",
    faq: [
      {
        answer: [
          "For your first few thousand words, no. Topic lists teach words like zebra and giraffe before words you’ll meet every day. Topics help later, for the areas you care about.",
        ],
        question: "Should I learn words by topic?",
      },
      {
        answer: [
          "Rooted Russian works it out from your answers, then introduces new words just beyond what you know. You can also say “I know this” on any new word.",
        ],
        question: "What if I already know some Russian?",
      },
    ],
    lede: [
      "Learn the most common words first. A fairly small set of very frequent words makes up most of everyday Russian, so each one pays off in almost everything you read or hear.",
      "Rooted Russian teaches about 5,000 of the most common Russian words in frequency order, starting just beyond what you already know.",
    ],
    limits:
      "Frequency order means some early words are small and abstract, like кото́рый (which) and мочь (can). They’re worth it, but they’re less fun than food or family.",
    sections: [
      {
        id: "frequency-beats-topics",
        paragraphs: [
          "Topic lists, like animals, colours or the kitchen, are easy to build but teach words you’ll rarely meet. A frequency list puts the words that appear in almost every conversation first.",
          "The gain is front-loaded: your first few hundred common words show up again and again, so you soon start recognising them in real Russian.",
        ],
        title: "Frequency beats topics",
      },
      {
        id: "good-list",
        paragraphs: [
          "Raw frequency lists need work. They include names and places, mix up words spelled the same way, and split verbs from their aspect partners.",
        ],
        title: "What makes a good frequency list",
      },
    ],
    slug: "which-russian-words-first",
    solution: [
      "Words come from a Russian frequency list, kept only where Wiktionary has a matching English entry.",
      "Words that are mostly names or places are held back.",
      "Verbs come with their aspect partners, and words spelled the same but stressed differently are kept apart.",
      "Your level comes from your answers, so new words start where you are.",
      "Explore sets group words by topic when you want them; three starter sets are free.",
    ],
    title: "Which Russian words to learn first",
  },
  {
    compare: ["anki", "memrise"],
    description:
      "Two things make Russian words stick: reviewing each word just before you’d forget it, and connecting it to words you already know. How spaced repetition and roots work together.",
    faq: [
      {
        answer: [
          "A few minutes a day beats an hour once a week. Short, regular rounds keep every word’s reviews on time.",
        ],
        question: "How long should I study each day?",
      },
      {
        answer: [
          "A root is the core that related words share. Ход means going, and with prefixes it becomes вы́ход (exit, going out), вход (entrance, going in) and перехо́д (crossing, going across).",
        ],
        question: "What is a Russian root?",
      },
    ],
    lede: [
      "Two things make Russian words stick: reviewing each word just before you’d forget it, and connecting it to words you already know.",
      "Rooted Russian does both. FSRS schedules every review, and each new word is shown next to the words that share its root.",
    ],
    limits:
      "Root families depend on the source data, so not every word has one shown. Reviews need an internet connection.",
    sections: [
      {
        id: "spacing",
        paragraphs: [
          "Memory fades on a curve: fast at first, then slower. A review just before you’d forget resets the curve and makes it shallower, so each gap can be longer than the last.",
          "That’s spaced repetition. FSRS, the algorithm Rooted Russian uses, predicts for each word when you’re about to forget it, and schedules the review then.",
        ],
        title: "Review just before you’d forget",
      },
      {
        id: "roots",
        paragraphs: [
          "Russian builds most of its vocabulary from roots and prefixes. Learn ход (going) and the prefixes вы- (out), в- (in) and пере- (across), and вы́ход, вход and перехо́д almost explain themselves.",
          "A new word that hangs from a root you know is far easier to keep than one that stands alone.",
        ],
        title: "Connect each word to ones you know",
      },
    ],
    slug: "remember-russian-words",
    solution: [
      "FSRS schedules each word’s next review for just before you’re likely to forget it.",
      "When a new word shares a root with one you know, the card says so: “Same root as вы́ход (exit), which you know.”",
      "Every word comes with its stress, audio and example sentences, so you learn it as sound and meaning, not just spelling.",
      "Each word shows its stage, Learning, Growing, Solid or Rooted, so you can see it take hold.",
    ],
    title: "How to remember Russian words",
  },
];

export function guide(slug: string) {
  return GUIDES.find((entry) => entry.slug === slug);
}
