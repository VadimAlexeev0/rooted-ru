// The primer's listen-and-pick drill (product spec §7.1.1). For each letter
// of a lesson the learner hears its example word and picks the one letter,
// of four, that is in it; then they read the lesson's real words and pick
// what each means. Pure: the caller passes the random source.

import { ALPHABET } from "./alphabet";
import type { Letter } from "./alphabet";
import { stripStress } from "./stress";

export const DRILL_OPTIONS = 4;

/** Hear a word, pick the letter in it. */
export interface HearQuestion {
  kind: "hear";
  /** What to speak, and to show once answered. */
  word: { ru: string; en: string };
  /** "К к" for each option; `answer` indexes into it. */
  options: string[];
  answer: number;
  /** The letter asked about, lower case, for highlighting in the word. */
  letter: string;
}

/** Read a word, pick its meaning. */
export interface ReadQuestion {
  kind: "read";
  word: { ru: string; en: string };
  options: string[];
  answer: number;
}

export type DrillQuestion = HearQuestion | ReadQuestion;

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [out[index], out[other]] = [out[other] as T, out[index] as T];
  }
  return out;
}

const shown = (letter: Letter) => `${letter.upper} ${letter.lower}`;

/**
 * Distractors are letters that aren't in the word, so exactly one option
 * is right. Same-lesson letters come first: they are the ones being
 * learned together, and the ones most easily confused.
 */
function hearQuestion(
  letter: Letter,
  lessonIndex: number,
  random: () => number
): HearQuestion {
  const spelled = stripStress(letter.example.ru).toLowerCase();
  const absent = (other: Letter) =>
    other.lower !== letter.lower && !spelled.includes(other.lower);
  const lesson = ALPHABET[lessonIndex]?.letters ?? [];
  const earlier = ALPHABET.slice(0, lessonIndex).flatMap((l) => l.letters);
  const later = ALPHABET.slice(lessonIndex + 1).flatMap((l) => l.letters);
  const distractors = [
    ...shuffled(lesson.filter(absent), random),
    ...shuffled(earlier.filter(absent), random),
    ...shuffled(later.filter(absent), random),
  ].slice(0, DRILL_OPTIONS - 1);
  const options = shuffled([letter, ...distractors], random);
  return {
    answer: options.indexOf(letter),
    kind: "hear",
    letter: letter.lower,
    options: options.map(shown),
    word: letter.example,
  };
}

function readQuestion(
  word: { ru: string; en: string },
  lessonIndex: number,
  random: () => number
): ReadQuestion {
  const pool = ALPHABET.slice(0, lessonIndex + 1).flatMap((lesson) => [
    ...lesson.words.map((w) => w.en),
    ...lesson.letters.map((l) => l.example.en),
  ]);
  const others = shuffled(
    [...new Set(pool)].filter((en) => en !== word.en),
    random
  ).slice(0, DRILL_OPTIONS - 1);
  const options = shuffled([word.en, ...others], random);
  return { answer: options.indexOf(word.en), kind: "read", options, word };
}

/** One lesson's drill: a hear question per letter, then a read per word. */
export function alphabetDrill(
  lessonIndex: number,
  random: () => number = Math.random
): DrillQuestion[] {
  const lesson = ALPHABET[lessonIndex];
  if (!lesson) {
    return [];
  }
  return [
    ...shuffled(lesson.letters, random).map((letter) =>
      hearQuestion(letter, lessonIndex, random)
    ),
    ...lesson.words.map((word) => readQuestion(word, lessonIndex, random)),
  ];
}
