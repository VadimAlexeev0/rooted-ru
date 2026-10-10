// Wiktionary marks stress with a combining acute (U+0301) after the vowel, and
// occasionally secondary stress with a combining grave (U+0300). A few
// precomposed letters also carry a grave.
const COMBINING_STRESS = /[̀́]/gu;
const PRECOMPOSED: Record<string, string> = {
  Ѐ: "Е",
  Ѝ: "И",
  ѐ: "е",
  ѝ: "и",
};
const PRECOMPOSED_RE = /[ЀЍѐѝ]/gu;
const VOWELS = "аеёиоуыэюяАЕЁИОУЫЭЮЯ";

export const STRESS_MARK = "́";

/** Removes stress marks, keeping ё and й intact. */
export function stripStress(text: string): string {
  return text
    .replace(PRECOMPOSED_RE, (char) => PRECOMPOSED[char] ?? char)
    .replace(COMBINING_STRESS, "");
}

/** Replaces ё with е, as most printed Russian does. */
export function foldYo(text: string): string {
  return text.replaceAll("ё", "е").replaceAll("Ё", "Е");
}

export interface StressSegment {
  text: string;
  stressed: boolean;
}

/**
 * Splits a stressed word into segments so a client can style the stressed
 * vowel (the design system marks it with an accent colour as well as the
 * acute). ё counts as stressed when the word has no other mark.
 */
export function splitStress(word: string): StressSegment[] {
  const chars = [...word];
  const stressed = new Set<number>();
  let bare = "";
  for (const char of chars) {
    if (char === "́") {
      stressed.add(bare.length - 1);
    } else if (char !== "̀") {
      bare += PRECOMPOSED[char] ?? char;
    }
  }
  if (stressed.size === 0) {
    const yo = [...bare].findIndex((char) => char === "ё" || char === "Ё");
    if (yo !== -1) {
      stressed.add(yo);
    }
  }
  const segments: StressSegment[] = [];
  for (const [index, char] of [...bare].entries()) {
    const isStressed = stressed.has(index);
    const last = segments.at(-1);
    if (last && !last.stressed && !isStressed) {
      last.text += char;
    } else {
      segments.push({ stressed: isStressed, text: char });
    }
  }
  return segments;
}

/** Counts vowels, so monosyllables can skip stress marks. */
export function syllableCount(word: string): number {
  let count = 0;
  for (const char of stripStress(word)) {
    if (VOWELS.includes(char)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Applies stress from a stressed reference form to plain text that matches
 * it once marks are removed, e.g. ("книгу", "кни́гу") → "кни́гу". Returns the
 * plain text unchanged when they don't match.
 */
export function applyStress(plain: string, stressed: string): string {
  if (stripStress(stressed).toLowerCase() !== plain.toLowerCase()) {
    return plain;
  }
  let out = "";
  let index = 0;
  for (const char of stressed) {
    if (char === "́" || char === "̀") {
      out += char;
    } else {
      out += plain[index] ?? "";
      index += 1;
    }
  }
  return out;
}
