import { foldYo, stripStress } from "@rooted-ru/content";

// Text helpers for building questions: finding a word's form inside a phrase
// or sentence, and the same grammatical form of another word.

const VOWELS = new Set("аеёиоуыэюяАЕЁИОУЫЭЮЯ");
const WORD = /[\p{L}̀́]+(?:-[\p{L}̀́]+)*/gu;

/** How words compare: no stress marks, ё as е, lower case. */
export function wordKey(text: string): string {
  return foldYo(stripStress(text)).toLowerCase();
}

export interface Token {
  start: number;
  end: number;
  text: string;
}

/** The words of a line, with their offsets. */
export function tokens(text: string): Token[] {
  return [...text.matchAll(WORD)].map((found) => ({
    end: found.index + found[0].length,
    start: found.index,
    text: found[0],
  }));
}

export interface FormRow {
  form: string;
  tags: string[];
}

export interface Found {
  token: Token;
  /** Tag sets of every form spelled like the token; [] is the lemma. */
  tagsets: string[][];
}

/**
 * The first word of `text` that is a form of the word, or null. One-word
 * forms only: a compound future ("бу́ду де́лать") can't be a single gap.
 */
export function findForm(
  text: string,
  lemma: string,
  forms: readonly FormRow[]
): Found | null {
  const byKey = new Map<string, string[][]>();
  for (const row of forms) {
    if (row.form.includes(" ")) {
      continue;
    }
    const key = wordKey(row.form);
    byKey.set(key, [...(byKey.get(key) ?? []), row.tags]);
  }
  const lemmaKey = wordKey(lemma);
  if (!byKey.has(lemmaKey)) {
    byKey.set(lemmaKey, [[]]);
  }
  for (const token of tokens(text)) {
    const tagsets = byKey.get(wordKey(token.text));
    if (tagsets) {
      return { tagsets, token };
    }
  }
  return null;
}

function sameTags(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((tag) => b.includes(tag));
}

/**
 * The word's form with one of the tag sets (tried in order), or null. An
 * empty tag set is the lemma, for words that don't inflect.
 */
export function formWith(
  lemma: string,
  forms: readonly FormRow[],
  tagsets: readonly (readonly string[])[]
): string | null {
  for (const tags of tagsets) {
    if (tags.length === 0) {
      return lemma;
    }
    const found = forms.find(
      (row) => !row.form.includes(" ") && sameTags(row.tags, tags)
    );
    if (found) {
      return found.form;
    }
  }
  return null;
}

/**
 * The word's form for a token that may be read several ways, or null when
 * the readings disagree: ма́тч is nominative or accusative, and игра́ / игру́
 * would need to know which.
 */
export function soleFormWith(
  lemma: string,
  forms: readonly FormRow[],
  tagsets: readonly (readonly string[])[]
): string | null {
  let sole: string | null = null;
  for (const tags of tagsets) {
    const form = formWith(lemma, forms, [tags]);
    if (!form) {
      continue;
    }
    if (sole !== null && wordKey(sole) !== wordKey(form)) {
      return null;
    }
    sole ??= form;
  }
  return sole;
}

/** Copies the capital letter of `like` onto `text`. */
export function caseLike(text: string, like: string): string {
  const first = like.at(0) ?? "";
  if (first !== first.toUpperCase() || first === first.toLowerCase()) {
    return text;
  }
  return (text.at(0)?.toUpperCase() ?? "") + text.slice(1);
}

/** The line with the token replaced by `gap`. */
export function withGap(text: string, token: Token, gap: string): string {
  return text.slice(0, token.start) + gap + text.slice(token.end);
}

export interface StressTarget {
  text: string;
  vowels: number[];
  answers: number[];
}

/**
 * A stressed word as a tap-the-stress question, or null when it makes a
 * poor one: one vowel, ё (always stressed), no mark, or more than a word.
 */
export function stressTarget(stressed: string): StressTarget | null {
  let text = "";
  const answers: number[] = [];
  for (const char of stressed) {
    if (char === "́") {
      answers.push(text.length - 1);
    } else if (char !== "̀") {
      text += char;
    }
  }
  if (!/^[\p{L}-]+$/u.test(text) || /[ёЁ]/u.test(text)) {
    return null;
  }
  const vowels: number[] = [];
  for (const [index, char] of [...text].entries()) {
    if (VOWELS.has(char)) {
      vowels.push(index);
    }
  }
  if (
    vowels.length < 2 ||
    answers.length === 0 ||
    !answers.every((at) => vowels.includes(at))
  ) {
    return null;
  }
  return { answers, text, vowels };
}

export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [out[index], out[other]] = [out[other] as T, out[index] as T];
  }
  return out;
}

/**
 * Options with the right ones first, shuffled; options spelled the same
 * merge, and the merged option is right when any of them was.
 */
export function choices(
  right: readonly string[],
  wrong: readonly string[],
  random: () => number
): { options: string[]; answers: number[] } {
  const rightKeys = new Set(right.map(wordKey));
  const seen = new Set<string>();
  const options: string[] = [];
  for (const option of [...right, ...wrong]) {
    const key = wordKey(option);
    if (!seen.has(key)) {
      seen.add(key);
      options.push(option);
    }
  }
  const order = shuffled(options, random);
  return {
    answers: order.flatMap((option, index) =>
      rightKeys.has(wordKey(option)) ? [index] : []
    ),
    options: order,
  };
}
