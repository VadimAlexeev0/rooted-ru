// What a practice round sends to the client (docs/practice-modes.md).
// Practice never schedules: these shapes only feed games and practice_log.

/** Every practice mode, in the order the hub lists them. */
export const PRACTICE_MODES = [
  "match",
  "stress",
  "case",
  "phrase",
  "confusable",
  "aspect",
  "roots",
  "gender",
] as const;
export type PracticeMode = (typeof PRACTICE_MODES)[number];

/** Marks the gap in a question's Russian line. */
export const GAP = "___";

/** Pick one of a few options. */
export interface ChoiceQuestion {
  kind: "choice";
  wordId: number;
  slug: string;
  /** The Russian line; GAP marks the blank when there is one. */
  ru: string;
  /** Its translation or gloss. */
  en: string | null;
  /** A line that narrows the answer down, e.g. which noun to use. */
  hint: string | null;
  options: string[];
  /** Indexes of options that count as right (usually one). */
  answers: number[];
  /** Shown after answering: the rule or the difference. */
  explain: string | null;
}

/** Tap the stressed vowel of `text`. */
export interface StressQuestion {
  kind: "stress";
  wordId: number;
  slug: string;
  /** The word without stress marks. */
  text: string;
  /** Indexes of the vowels in `text`, the tappable letters. */
  vowels: number[];
  /** The stressed vowel indexes; any of them is right. */
  answers: number[];
  /** The gloss, plus the form's grammar for an inflected form. */
  en: string;
}

export type QuizQuestion = ChoiceQuestion | StressQuestion;

export interface MatchPair {
  wordId: number;
  slug: string;
  lemma: string;
  gloss: string;
}

/** One Match board: pairs to join, and an optional heading (a root). */
export interface MatchBoard {
  heading: string | null;
  pairs: MatchPair[];
}

export type PracticeRound =
  | { kind: "quiz"; questions: QuizQuestion[] }
  | { kind: "match"; boards: MatchBoard[] };
