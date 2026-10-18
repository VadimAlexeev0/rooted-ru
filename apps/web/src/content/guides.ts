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
  /** Links the public list of the commonest words under "Read next". */
  wordList?: boolean;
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
      "No self-rating scale. You say whether you remembered or pick the meaning, and FSRS schedules from that. There’s no Hard button to fall into a trap with.",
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
    compare: ["duolingo", "memrise"],
    description:
      "An honest look at Duolingo’s Russian course: what it does well, where it falls short (vocabulary, stress, cases, energy), and who it suits.",
    faq: [
      {
        answer: [
          "Unlikely. Learners and reviews describe finishing the Russian course at around A1 to A2. Understanding real Russian takes far more vocabulary, grammar and listening than the course covers.",
        ],
        question: "Can you become fluent in Russian with Duolingo alone?",
      },
      {
        answer: [
          "Its Russian course doesn’t show stress marks (checked by Vadim Alexeev in October 2026), so you have to catch the stress from the audio for every word.",
        ],
        question: "Does Duolingo show Russian stress?",
      },
      {
        answer: [
          "Yes, as a way to start. It’s free, short and gets you into a daily habit. Just don’t expect it to take you far on its own.",
        ],
        question: "Is Duolingo worth using for Russian at all?",
      },
    ],
    lede: [
      "For a first taste of Russian, yes: it’s free to start, the lessons are short, and it gets you into a daily habit. For reaching the point where you understand real Russian, no.",
      "It teaches a limited set of words, shows no stress marks, explains little of the grammar, and since 2025 rations free practice with energy. If vocabulary is what’s holding you back, a vocabulary app will move you faster.",
    ],
    limits:
      "Rooted Russian isn’t a course either. It teaches the words, not grammar, listening or conversation.",
    sections: [
      {
        id: "does-well",
        paragraphs: [
          "Duolingo is free to start and asks for a few minutes a day. It mixes reading, listening and speaking exercises, and its streaks make it easy to keep showing up. For the first weeks of Russian, that’s a real help.",
        ],
        title: "What it does well",
      },
      {
        id: "vocabulary",
        paragraphs: [
          "The course teaches words through its sentences, and that set is limited. Reviews and learner threads describe finishing at around A1 to A2: able to read simple sentences, lost when a native speaker talks.",
        ],
        title: "It doesn’t teach enough words",
      },
      {
        id: "stress",
        paragraphs: [
          "The Russian course doesn’t show stress marks (checked by Vadim Alexeev in October 2026). In Russian, unstressed о sounds like а and stress can change the meaning, as in за́мок (castle) and замо́к (lock). Without the mark you have to catch the stress by ear, every time.",
        ],
        title: "It doesn’t show stress",
      },
      {
        id: "cases",
        paragraphs: [
          "Russian has six cases, and Duolingo teaches them mostly by marking answers wrong. Learners describe picking up the endings by trial and error, without being told why.",
        ],
        title: "It explains little grammar",
      },
      {
        id: "game",
        paragraphs: [
          "Streaks, leagues and gems keep you opening the app, but they measure activity, not what you remember. Since 2025, free practice runs on energy that drains with every exercise, right or wrong, and runs out after a few lessons.",
        ],
        title: "The game gets in the way",
      },
    ],
    slug: "is-duolingo-good-for-russian",
    solution: [
      "About 5,000 of the most common Russian words, most common first, starting from your level.",
      "A stress mark on every word, and audio generated from the stress-marked text.",
      "Each word’s forms, case by case, on its word page.",
      "Progress you can see per word, Learning to Rooted, instead of points and leagues.",
      "Unlimited free reviews and new words: no hearts, energy or ads.",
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
      {
        label: "Duolingo wiki: Energy",
        url: "https://duolingo.fandom.com/wiki/Energy",
      },
      {
        label: "Change.org: Duolingo hearts, not energy",
        url: "https://www.change.org/p/duolingo-hearts-not-energy",
      },
    ],
    title: "Is Duolingo good for learning Russian? An honest review",
  },
  {
    compare: ["duolingo", "clozemaster"],
    description:
      "How Duolingo’s energy system works, why free practice runs out after a few lessons, and how to keep practising Russian without paying.",
    faq: [
      {
        answer: [
          "Energy refills over time. You can top it up by watching ads or spending gems (checked by Vadim Alexeev in October 2026), and Duolingo’s paid plan, Super, removes the limit.",
        ],
        question: "How do I get Duolingo energy back?",
      },
      {
        answer: [
          "Reviews and new words in Rooted Russian are free and unlimited. Premium adds extras like practice games and every Explore set, but core study is never limited.",
        ],
        question: "Is Rooted Russian limited on the free plan?",
      },
    ],
    lede: [
      "Since 2025, Duolingo’s free plan runs on energy: every exercise uses some, right or wrong, and a full bar lasts only a few lessons. When it’s gone, you wait, watch ads, spend gems or pay for Super.",
      "To keep practising Russian vocabulary for free, Rooted Russian has no hearts, energy or ads: reviews and new words are unlimited.",
    ],
    limits:
      "Rooted Russian practises vocabulary, not Duolingo’s mix of sentences, listening and speaking.",
    sections: [
      {
        id: "how-energy-works",
        paragraphs: [
          "Energy replaced hearts for many accounts in 2025. Hearts were lost only on mistakes; energy drains on every exercise, so even perfect lessons use it up. Learners report a bar of about 25 units.",
          "The change wasn’t popular. A petition asking Duolingo to drop it gathered almost 3,000 signatures, and the fan wiki records it as widely seen as a push toward Super. The rollout has been uneven, so some accounts still have hearts.",
        ],
        title: "How Duolingo energy works",
      },
      {
        id: "keep-practising",
        paragraphs: [
          "Running out of energy is a good moment to work on what Duolingo covers least: vocabulary. Every word you know makes the next lesson easier.",
        ],
        title: "Keep practising when it runs out",
      },
    ],
    slug: "duolingo-energy",
    solution: [
      "Unlimited reviews and new words on the free plan, every day.",
      "No hearts, energy, gems or ads.",
      "Rounds of 10, 20 or 40 cards, so a few minutes still counts.",
      "If you stop paying for Premium, you keep every word and keep studying.",
    ],
    sources: [
      {
        label: "Duolingo wiki: Energy",
        url: "https://duolingo.fandom.com/wiki/Energy",
      },
      {
        label: "Change.org: Duolingo hearts, not energy",
        url: "https://www.change.org/p/duolingo-hearts-not-energy",
      },
      {
        label: "Android Authority: quitting Duolingo over energy",
        url: "https://www.androidauthority.com/quitting-duolingo-energy-system-3599842/",
      },
    ],
    title: "Out of Duolingo energy? How to keep practising Russian",
  },
  {
    compare: ["duolingo", "clozemaster", "anki"],
    description:
      "Finished Duolingo’s Russian course? A step-by-step plan for what to do next: find your level, build vocabulary, learn stress and the cases, then read and listen.",
    faq: [
      {
        answer: [
          "Learners and reviews put it at around A1 to A2: simple sentences, but not real conversation or native-speed listening.",
        ],
        question: "What level is the end of Duolingo Russian?",
      },
      {
        answer: [
          "Vocabulary, for most learners. It’s the biggest gap between finishing the course and understanding real Russian.",
        ],
        question: "What should I focus on first?",
      },
    ],
    lede: [
      "Finishing Duolingo’s Russian course usually leaves you around A1 to A2. The next step is vocabulary: most of what you can’t understand yet is words you don’t know.",
      "Find out how many of the most common words you know, fill the gap most common first with their stress, then add the cases and real listening.",
    ],
    limits:
      "Rooted Russian covers the vocabulary steps. Grammar, listening and speaking need other practice.",
    sections: [
      {
        id: "step-1",
        paragraphs: [
          "Start with a measure, not a guess. Rooted Russian works out your level from your first answers and shows it as roughly how many of the most common words you know, such as “You know roughly the top 1,500 words”.",
        ],
        title: "1. Find out how many words you know",
      },
      {
        id: "step-2",
        paragraphs: [
          "Learn the most common words you don’t know yet, in order of frequency. A few minutes a day, on a spaced repetition schedule, adds words steadily without a pile of reviews.",
        ],
        title: "2. Fill the vocabulary gap, most common first",
      },
      {
        id: "step-3",
        paragraphs: [
          "Learn each word with its stress mark and its sound. Duolingo’s Russian course doesn’t show stress, so words you learned there may need their stress checked.",
        ],
        title: "3. Learn the stress of every word",
      },
      {
        id: "step-4",
        paragraphs: [
          "Get the six cases straight: what each one does and what its endings look like. Endings are much easier to notice on words you already know well.",
        ],
        title: "4. Get the cases straight",
      },
      {
        id: "step-5",
        paragraphs: [
          "Read and listen to real Russian a little every day, at a level where you know most of the words. Each word you learn makes more of it make sense.",
        ],
        title: "5. Read and listen every day",
      },
    ],
    slug: "finished-duolingo-russian",
    solution: [
      "A level estimate from your answers: no placement test.",
      "About 5,000 of the most common words, starting just beyond what you know.",
      "Stress marks and audio on every word.",
      "Each word’s case forms on its word page.",
      "FSRS scheduling in rounds of 10, 20 or 40 cards.",
    ],
    sources: [
      {
        label: "Kaiwa: Duolingo Russian vs real speaking (2026)",
        url: "https://trykaiwa.com/blog/russian-duolingo-vs-real-speaking-2026",
      },
    ],
    title: "Finished Duolingo Russian? What to do next",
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
      "Explore sets group words by topic when you want them; six starter sets are free.",
    ],
    title: "Which Russian words to learn first",
    wordList: true,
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
