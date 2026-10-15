import { foldYo, stripStress } from "./stress";
import { transliterate } from "./translit";

const CYRILLIC = /[Ѐ-ӿ]/u;
const LATIN = /[a-z]/iu;
const NOT_RUSSIAN_LETTER = /[^а-яё0-9]/gu;
const NOT_LATIN_LETTER = /[^a-z0-9]/gu;

/**
 * The key Russian text is matched on: lower case, no stress marks, ё as е,
 * letters and digits only. "Кни́га", "книга" and "КНИГА" share a key, and so
 * do "всё" and "все", "кто-нибудь" and "кто нибудь".
 */
export function russianKey(text: string): string {
  return foldYo(stripStress(text).toLowerCase()).replace(
    NOT_RUSSIAN_LETTER,
    ""
  );
}

// Applied in order. Learners type Russian in Latin letters in many ways
// (zdravstvuyte, zdravstvujte, zdravstvuite; shch, sch, sh for щ), so both the
// stored romanisation and the query are folded to the same loose key.
const LATIN_FOLDS: [RegExp, string][] = [
  [/shch|shh|sch/gu, "s"],
  [/tch/gu, "c"],
  [/ch/gu, "c"],
  [/sh/gu, "s"],
  [/zh/gu, "z"],
  [/kh/gu, "h"],
  [/x/gu, "h"],
  [/ts|tz/gu, "c"],
  [/w/gu, "v"],
  // ya, ia, ja (and iya, ija) → a; likewise for u, o and e.
  [/[yji]+(?<vowel>[aoue])/gu, "$<vowel>"],
  [/[yj]/gu, "i"],
  [/(?<letter>.)\k<letter>+/gu, "$<letter>"],
];

/** The loose key Latin-letter Russian is matched on (see LATIN_FOLDS). */
export function latinKey(text: string): string {
  let key = text.toLowerCase().replace(NOT_LATIN_LETTER, "");
  for (const [pattern, replacement] of LATIN_FOLDS) {
    key = key.replace(pattern, replacement);
  }
  return key;
}

/**
 * The latin keys a Russian word is found by: its romanisation with ё as
 * "yo" and as "e", since learners type ещё as both "eshchyo" and "eshche".
 */
export function russianLatinKeys(text: string): string[] {
  return [
    ...new Set([
      latinKey(transliterate(text)),
      latinKey(transliterate(foldYo(text))),
    ]),
  ].filter(Boolean);
}

/** The key English glosses are matched on: lower case, words and spaces. */
export function englishKey(text: string): string {
  return text
    .toLowerCase()
    .replaceAll(/[^a-z0-9' ]/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim();
}

export type SearchKeys =
  | { kind: "empty" }
  | { kind: "russian"; russian: string }
  | { kind: "latin"; english: string; latin: string };

/**
 * Works out how to match a search query. Cyrillic queries match Russian
 * words and their forms; Latin queries match both romanised Russian
 * ("privet") and English glosses ("hello").
 */
export function searchKeys(query: string): SearchKeys {
  if (CYRILLIC.test(query)) {
    const russian = russianKey(query);
    return russian ? { kind: "russian", russian } : { kind: "empty" };
  }
  if (LATIN.test(query)) {
    const latin = latinKey(query);
    const english = englishKey(query);
    return latin || english
      ? { english, kind: "latin", latin }
      : { kind: "empty" };
  }
  return { kind: "empty" };
}

const LEADING_FILLER = /^(?:to|a|an|the|be) /u;

/**
 * The English terms a gloss is found by: each comma- or semicolon-separated
 * phrase without parentheticals or a leading "to"/"a"/"the", so "to lecture,
 * to give a lecture" gives "lecture" and "give a lecture".
 */
export function glossTerms(gloss: string): string[] {
  const terms = new Set<string>();
  const withoutNotes = gloss.replaceAll(/\([^)]*\)/gu, " ");
  for (const phrase of withoutNotes.split(/[,;]/u)) {
    let term = englishKey(phrase);
    while (LEADING_FILLER.test(term)) {
      term = term.replace(LEADING_FILLER, "");
    }
    if (term) {
      terms.add(term);
    }
  }
  return [...terms];
}

export interface SearchRow {
  kind: "russian" | "latin" | "english";
  term: string;
  weight: number;
}

/** What search terms are built from: the lemma, its forms and its senses. */
export interface SearchableWord {
  lemma: string;
  forms: readonly { form: string }[];
  senses: readonly { gloss: string }[];
}

/**
 * The search_term rows for one word (see packages/db search_term): Russian
 * keys of the lemma (weight 0) and forms (1), Latin keys of the lemma (0),
 * and English terms of the first gloss (0) and the next three (2).
 */
export function searchTerms(word: SearchableWord): SearchRow[] {
  const best = new Map<string, SearchRow>();
  const add = (kind: SearchRow["kind"], term: string, weight: number) => {
    if (!term) {
      return;
    }
    const id = `${kind}:${term}`;
    const existing = best.get(id);
    if (!existing || existing.weight > weight) {
      best.set(id, { kind, term, weight });
    }
  };
  add("russian", russianKey(word.lemma), 0);
  for (const form of word.forms) {
    add("russian", russianKey(form.form), 1);
  }
  for (const key of russianLatinKeys(word.lemma)) {
    add("latin", key, 0);
  }
  for (const [index, sense] of word.senses.slice(0, 4).entries()) {
    for (const term of glossTerms(sense.gloss)) {
      add("english", term, index === 0 ? 0 : 2);
    }
  }
  return [...best.values()].toSorted((a, b) =>
    `${a.kind}:${a.term}`.localeCompare(`${b.kind}:${b.term}`)
  );
}
