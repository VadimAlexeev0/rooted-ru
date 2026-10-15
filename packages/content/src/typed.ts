import { editDistance } from "./lookalike";
import { latinKey, russianKey, russianLatinKeys } from "./search";

/** How a typed answer compares to the word (product spec §4.3). */
export type TypedResult = "exact" | "slip" | "wrong";

const CYRILLIC = /[Ѐ-ӿ]/u;

/**
 * Grades a typed answer against a word and its forms. Stress marks, ё/е,
 * case and punctuation never matter. Learners without a Russian keyboard
 * may type it in Latin letters, matched the way search matches them.
 *
 * - exact: the word itself.
 * - slip: one letter off (two for long words), or another form of the word.
 * - wrong: anything else, including nothing.
 */
export function gradeTyped(
  typed: string,
  lemma: string,
  forms: readonly string[] = []
): TypedResult {
  if (CYRILLIC.test(typed)) {
    const key = russianKey(typed);
    const target = russianKey(lemma);
    if (!key) {
      return "wrong";
    }
    if (key === target) {
      return "exact";
    }
    const allowed = target.length >= 8 ? 2 : 1;
    if (target.length >= 3 && editDistance(key, target, allowed) <= allowed) {
      return "slip";
    }
    return forms.some((form) => russianKey(form) === key) ? "slip" : "wrong";
  }
  const key = latinKey(typed);
  if (!key) {
    return "wrong";
  }
  const targets = russianLatinKeys(lemma);
  if (targets.includes(key)) {
    return "exact";
  }
  if (
    targets.some(
      (target) => target.length >= 4 && editDistance(key, target, 1) <= 1
    )
  ) {
    return "slip";
  }
  return forms.some((form) => russianLatinKeys(form).includes(key))
    ? "slip"
    : "wrong";
}
