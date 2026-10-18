import type { PracticeMode } from "@rooted-ru/api/practice/types";

export type {
  ChoiceQuestion,
  MatchBoard,
  MatchPair,
  PracticeMode,
  PracticeRound,
  QuizQuestion,
  StressQuestion,
} from "@rooted-ru/api/practice/types";

// The practice hub's copy (docs/practice-modes.md), shared by web and
// native. The order is the hub's order.

export interface ModeCopy {
  title: string;
  /** What the mode trains, one line in the hub. */
  blurb: string;
  /** The instruction above each question. */
  ask: string;
  /** Why the mode can't deal a round yet. */
  needs: string;
  /** A taste of the mode in Russian, for the hub's tile. */
  sample: string;
}

export const MODE_COPY: Record<PracticeMode, ModeCopy> = {
  aspect: {
    ask: "Pick its partner",
    blurb: "Pair each verb with its other aspect: де́лать and сде́лать.",
    needs: "Study a few verbs first.",
    sample: "де́лать → сде́лать",
    title: "Aspect partners",
  },
  case: {
    ask: "Which form fits?",
    blurb: "Put a noun in the case a verb or preposition needs.",
    needs: "Study a few verbs and prepositions first.",
    sample: "помога́ть бра́ту",
    title: "Case trainer",
  },
  confusable: {
    ask: "Which word fits?",
    blurb: "Tell apart the words learners mix up, like в and на.",
    needs: "Study a few more words first.",
    sample: "в · на",
    title: "Easily confused",
  },
  gender: {
    ask: "Он, она or оно?",
    blurb: "Sort nouns by gender, with the endings that give it away.",
    needs: "Study a few nouns first.",
    sample: "он · она́ · оно́",
    title: "Gender sort",
  },
  match: {
    ask: "Pick a word, then its meaning",
    blurb: "Pair words with their meanings, three boards against the clock.",
    needs: "Study a few words first.",
    sample: "кот = cat",
    title: "Match",
  },
  phrase: {
    ask: "Complete the phrase",
    blurb: "Finish common phrases: приня́ть реше́ние, not сде́лать.",
    needs: "Study a few more words first.",
    sample: "приня́ть реше́ние",
    title: "Phrase builder",
  },
  roots: {
    ask: "Match the family",
    blurb: "Words that grow from one root, matched to their meanings.",
    needs: "Study a few more words first.",
    sample: "-вод-",
    title: "Root families",
  },
  stress: {
    ask: "Tap the stressed vowel",
    blurb: "Find the stress in words and their forms: рука́, but ру́ку.",
    needs: "Study a few words first.",
    sample: "рука́ · ру́ку",
    title: "Tap the stress",
  },
};

/** The hub's order. */
export const MODE_ORDER: PracticeMode[] = [
  "match",
  "stress",
  "case",
  "phrase",
  "confusable",
  "aspect",
  "roots",
  "gender",
];

export function isPracticeMode(value: string): value is PracticeMode {
  return (MODE_ORDER as string[]).includes(value);
}
