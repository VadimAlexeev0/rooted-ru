import { applyStress, stripStress, syllableCount } from "@rooted-ru/content";

// Models are unreliable at Russian stress, and a wrong mark in a usage note
// teaches the wrong pronunciation. So every Russian word in a note is checked
// against the stressed forms the seed already has (word_form and lemmas):
// a wrong mark is corrected when the dictionary knows one stress, and removed
// when the word has several (a homograph) and the model's matches none.

/** Stressed spellings by lowercase bare word, e.g. "горы" → {"горы́", "го́ры"}. */
export type KnownStress = Map<string, Set<string>>;

const RUSSIAN_WORD = /[\p{Script=Cyrillic}̀́]+/gu;
const hasMark = (text: string) => /[̀́]/u.test(text);

/** The bare, lowercase spellings in `text` worth looking up. */
export function russianWords(text: string): string[] {
  const out = new Set<string>();
  for (const [token] of text.matchAll(RUSSIAN_WORD)) {
    if (syllableCount(token) >= 2) {
      out.add(stripStress(token).toLowerCase());
    }
  }
  return [...out];
}

/** Adds a stressed spelling; forms with no mark and no ё say nothing about stress. */
export function addKnown(known: KnownStress, stressed: string) {
  const lower = stressed.toLowerCase();
  if (!hasMark(lower) && !lower.includes("ё")) {
    return;
  }
  const bare = stripStress(lower);
  const set = known.get(bare) ?? new Set<string>();
  set.add(lower);
  known.set(bare, set);
}

export interface StressCheck {
  text: string;
  /** Marks moved to the dictionary's stress. */
  corrected: number;
  /** Marks removed: the word has several stresses and the model's was none of them. */
  removed: number;
  /** Words given a mark they lacked, when the dictionary knows one stress. */
  added: number;
}

export function checkStress(text: string, known: KnownStress): StressCheck {
  const result = { added: 0, corrected: 0, removed: 0 };
  const checked = text.replace(RUSSIAN_WORD, (token) => {
    if (syllableCount(token) < 2) {
      return token;
    }
    const plain = stripStress(token);
    const options = known.get(plain.toLowerCase());
    if (!options) {
      return token;
    }
    const marked = hasMark(token);
    if (marked && options.has(token.toLowerCase())) {
      return token;
    }
    if (options.size === 1) {
      const [only] = options;
      const fixed = applyStress(plain, only ?? "");
      if (fixed === token) {
        return token;
      }
      if (marked) {
        result.corrected += 1;
      } else if (hasMark(fixed)) {
        result.added += 1;
      }
      return fixed;
    }
    if (marked) {
      result.removed += 1;
      return plain;
    }
    return token;
  });
  return { ...result, text: checked };
}
