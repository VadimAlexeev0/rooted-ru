import { stripStress } from "@rooted-ru/content";
import type { Database } from "@rooted-ru/db";
import { word, wordForm } from "@rooted-ru/db/schema/content";
import { and, asc, eq, inArray, isNotNull, lte } from "drizzle-orm";

import { glossOf } from "../gloss";
import { chunks } from "../study/plan";
import type { Enrichment } from "./enrichment";
import { enrichmentById } from "./enrichment";
import type { Ctx, PoolWord } from "./pool";
import { formsById, practiceWord, wordsById } from "./pool";
import type { FormRow, Token } from "./text";
import {
  caseLike,
  choices,
  findForm,
  shuffled,
  tokens,
  withGap,
  wordKey,
} from "./text";
import { GAP } from "./types";
import type { ChoiceQuestion, PracticeRound } from "./types";

// Case trainer: a studied verb or preposition's pattern with a gap, and one
// noun in a few cases. Built from the AI's government patterns, e.g.
// "помога́ть кому́ (+ dative)", and the noun's inflection table. The noun
// comes from the word's own collocations where one fits the pattern
// (занима́ться спо́ртом), so the phrase means something; otherwise a common
// noun fills in, but only after a preposition or where a person fits, since
// a random thing after a verb is often nonsense (боле́ть при́нципом).

export const CASE_SIZE = 10;
/** Common nouns used when the learner has studied too few. */
const COMMON_NOUN_RANK = 1500;

const CASES = [
  "nominative",
  "genitive",
  "dative",
  "accusative",
  "instrumental",
  "prepositional",
] as const;
type Case = (typeof CASES)[number];

const QUESTION_WORDS = new Map<string, "person" | "thing">([
  ["кто", "person"],
  ["кого", "person"],
  ["кому", "person"],
  ["кем", "person"],
  ["ком", "person"],
  ["что", "thing"],
  ["чего", "thing"],
  ["чему", "thing"],
  ["чем", "thing"],
]);

const VOWEL = /[аеёиоуыэюя]/u;
/** Prepositions with a longer form before some words: в/во, с/со, к/ко, о/об. */
const SHORT_FORM = new Map([
  ["во", "в"],
  ["со", "с"],
  ["ко", "к"],
  ["об", "о"],
  ["обо", "о"],
]);
const baseKey = (key: string) => SHORT_FORM.get(key) ?? key;

/**
 * The preposition as it reads before `next`: во вто́рник but в го́род, со
 * стола́ but с дру́гом, ко всем, об о́фисе. Other prepositions pass through.
 */
export function prepositionBefore(preposition: string, next: string): string {
  const key = baseKey(wordKey(preposition));
  const after = wordKey(next);
  const cluster = after.length > 1 && !VOWEL.test(after[1] ?? "");
  if (key === "в") {
    return /^[вф]/u.test(after) && cluster ? "во" : "в";
  }
  if (key === "с") {
    return /^[сзшж]/u.test(after) && cluster ? "со" : "с";
  }
  if (key === "к") {
    return /^(?:вс|мн)/u.test(after) ? "ко" : "к";
  }
  if (key === "о") {
    return /^[аиоуэ]/u.test(after) ? "об" : "о";
  }
  return preposition;
}

/** The pattern with the preposition before the gap fitted to `noun`. */
export function fitPattern(ru: string, noun: string): string {
  const parts = ru.split(" ");
  const gap = parts.indexOf(GAP);
  const before = parts[gap - 1];
  if (gap > 0 && before) {
    parts[gap - 1] = prepositionBefore(before, noun);
  }
  return parts.join(" ");
}

/** The words before the gap, "боле́ть за", for the explanation. */
const leadOf = (pattern: Pattern) =>
  pattern.ru
    .split(" ")
    .filter((part) => part !== GAP)
    .join(" ");

// "помога́ть кому́ (+ dative)", "боле́ть за кого́ (за + accusative)" or
// "на что (+ accusative: onto, to)". Patterns naming two cases don't parse.
const PATTERN =
  /^(?<lead>[^(]+?)\s*\((?:[^+():]*)\+\s*(?<case>[a-z]+)\s*(?::\s*(?<note>[^)]*))?\)\s*$/u;

export interface Pattern {
  /** The pattern with GAP where the noun goes: "помога́ть ___". */
  ru: string;
  case: Case;
  /** Who fits the gap: a person (кому), a thing (что) or either. */
  slot: "person" | "thing" | "any";
  /** What this pattern means, when the AI gave it: "onto, to, for". */
  note: string | null;
}

/** Parses one government pattern, or null when it doesn't parse. */
export function parsePattern(text: string): Pattern | null {
  const groups = PATTERN.exec(text.trim())?.groups;
  const grammar = groups?.case as Case | undefined;
  if (!groups?.lead || !grammar || !CASES.includes(grammar)) {
    return null;
  }
  const parts = groups.lead.split(/\s+/u);
  let gap = -1;
  const slots = new Set<"person" | "thing">();
  for (const [index, part] of parts.entries()) {
    const kinds = part
      .split("/")
      .map((option) => QUESTION_WORDS.get(wordKey(option)));
    if (kinds.every(Boolean)) {
      if (gap !== -1) {
        return null;
      }
      gap = index;
      for (const kind of kinds) {
        slots.add(kind as "person" | "thing");
      }
    }
  }
  if (gap === -1) {
    return null;
  }
  parts[gap] = GAP;
  return {
    case: grammar,
    note: groups.note?.trim() || null,
    ru: parts.join(" "),
    slot: slots.size === 1 ? ([...slots][0] ?? "any") : "any",
  };
}

/**
 * The patterns a question can use. A word with patterns in different cases
 * (на что / на чём) is only ambiguous without notes, so those patterns need
 * a note that says which meaning is meant.
 */
export function usablePatterns(government: readonly string[]): Pattern[] {
  const parsed = government.flatMap((text) => {
    const found = parsePattern(text);
    return found ? [found] : [];
  });
  const cases = new Set(parsed.map((found) => found.case));
  return cases.size > 1 ? parsed.filter((found) => found.note) : parsed;
}

export interface Noun {
  id: number;
  lemma: string;
  gloss: string | null;
  animate: boolean | null;
  forms: FormRow[];
}

/** The noun's singular form in each case, when the table has them all. */
export function caseForms(forms: readonly FormRow[]): Map<Case, string> | null {
  const out = new Map<Case, string>();
  for (const grammar of CASES) {
    const found = forms.find(
      (row) =>
        row.tags.includes(grammar) &&
        row.tags.includes("singular") &&
        !row.form.includes(" ")
    );
    if (!found) {
      return null;
    }
    out.set(grammar, found.form);
  }
  // Nouns with a separate locative (в лесу́) make the prepositional unsafe.
  return forms.some((row) => row.tags.includes("locative")) ? null : out;
}

export function caseQuestion(
  head: PoolWord,
  pattern: Pattern,
  noun: Noun,
  random: () => number
): ChoiceQuestion | null {
  const table = caseForms(noun.forms);
  const right = table?.get(pattern.case);
  if (!table || !right) {
    return null;
  }
  const wrong = shuffled(
    CASES.filter((grammar) => grammar !== pattern.case).map(
      (grammar) => table.get(grammar) ?? ""
    ),
    random
  ).filter((form) => wordKey(form) !== wordKey(right));
  const { answers, options } = choices([right], wrong.slice(0, 3), random);
  if (options.length < 3) {
    return null;
  }
  const ru = fitPattern(pattern.ru, noun.lemma);
  return {
    answers,
    en: [head.gloss, pattern.note].filter(Boolean).join(" · ") || null,
    explain: `${leadOf(pattern)} takes the ${pattern.case}: ${ru.replace(GAP, right)}.`,
    hint: `Use ${noun.lemma}${noun.gloss ? ` (${noun.gloss})` : ""}`,
    kind: "choice",
    options,
    ru,
    slug: head.slug,
    wordId: head.id,
  };
}

export interface Slot {
  phrase: { ru: string; en: string };
  token: Token;
  pattern: Pattern;
  /** Every case the head takes in this position, the pattern's included. */
  rivals: Case[];
}

/**
 * Where a collocation puts a noun in one of the word's patterns: the word
 * after the pattern's preposition (боле́ть за кома́нду) or, without one,
 * the word right after the head (занима́ться спо́ртом). Whether that word
 * really is a noun in the pattern's case is checked against its forms.
 */
export function caseSlots(
  head: PoolWord,
  headForms: readonly FormRow[],
  patterns: readonly Pattern[],
  phrase: { ru: string; en: string }
): Slot[] {
  const found = findForm(phrase.ru, head.lemma, headForms);
  if (!found) {
    return [];
  }
  const words = tokens(phrase.ru);
  const at = words.findIndex((each) => each.start === found.token.start);
  const headKey = wordKey(head.lemma);
  // The preposition before the gap, or "" straight after the head.
  const leadKey = (pattern: Pattern) => {
    const parts = pattern.ru.split(" ");
    const before = parts[parts.indexOf(GAP) - 1];
    return before && wordKey(before) !== headKey
      ? baseKey(wordKey(before))
      : "";
  };
  const out: Slot[] = [];
  for (const pattern of patterns) {
    const preposition = leadKey(pattern);
    const rivals = patterns
      .filter((other) => leadKey(other) === preposition)
      .map((other) => other.case);
    let next = at + 1;
    if (preposition) {
      const index = words.findIndex(
        (each, position) =>
          position > at && baseKey(wordKey(each.text)) === preposition
      );
      if (index === -1) {
        continue;
      }
      next = index + 1;
    }
    const token = words[next];
    if (token) {
      out.push({ pattern, phrase, rivals, token });
    }
  }
  return out;
}

export interface NounForm {
  wordId: number;
  form: string;
  tags: string[];
}

/** Tags that make a form a poor option: rare, dialect or special uses. */
const ODD = new Set([
  "locative",
  "partitive",
  "vocative",
  "uncommon",
  "poetic",
  "colloquial",
  "proscribed",
  "archaic",
]);

/** A collocation as a question: the noun gapped, its other cases offered. */
export function slotQuestion(
  head: PoolWord,
  slot: Slot,
  found: NounForm,
  noun: { lemma: string; gloss: string | null },
  forms: readonly FormRow[],
  random: () => number
): ChoiceQuestion | null {
  const number = found.tags.includes("plural") ? "plural" : "singular";
  const right = caseLike(found.form, slot.token.text);
  const wrong = CASES.filter(
    (grammar) => grammar !== slot.pattern.case
  ).flatMap((grammar) => {
    const row = forms.find(
      (each) =>
        each.tags.includes(grammar) &&
        each.tags.includes(number) &&
        !each.form.includes(" ") &&
        !each.tags.some((tag) => ODD.has(tag))
    );
    return row && wordKey(row.form) !== wordKey(right)
      ? [caseLike(row.form, slot.token.text)]
      : [];
  });
  const { answers, options } = choices(
    [right],
    shuffled(wrong, random).slice(0, 3),
    random
  );
  if (options.length < 3) {
    return null;
  }
  return {
    answers,
    en: slot.phrase.en,
    explain: `${leadOf(slot.pattern)} takes the ${slot.pattern.case}: ${slot.phrase.ru}.`,
    hint: `Use ${noun.lemma}${noun.gloss ? ` (${noun.gloss})` : ""}${number === "plural" ? ", plural" : ""}`,
    kind: "choice",
    options,
    ru: withGap(slot.phrase.ru, slot.token, GAP),
    slug: head.slug,
    wordId: head.id,
  };
}

/** Noun forms spelled like each key (lower case, no stress marks). */
async function nounForms(
  db: Database,
  keys: readonly string[]
): Promise<Map<string, NounForm[]>> {
  const parts = await Promise.all(
    chunks([...new Set(keys)]).map((part) =>
      db
        .select({
          bare: wordForm.bare,
          form: wordForm.form,
          tags: wordForm.tags,
          wordId: wordForm.wordId,
        })
        .from(wordForm)
        .innerJoin(
          word,
          and(eq(word.id, wordForm.wordId), practiceWord, eq(word.pos, "noun"))
        )
        .where(inArray(wordForm.bare, part))
    )
  );
  const out = new Map<string, NounForm[]>();
  for (const row of parts.flat()) {
    const key = row.bare.toLowerCase();
    out.set(key, [...(out.get(key) ?? []), row]);
  }
  return out;
}

const bareOf = (token: Token) => stripStress(token.text).toLowerCase();

/**
 * The noun form a slot holds, when it can only be read one way. мы́сли in
 * "чита́ть мы́сли" could be accusative plural or dative singular, and
 * чита́ть takes both (что, кому́), so it isn't asked.
 */
export function soleReading(
  rows: readonly NounForm[],
  slot: Pick<Slot, "pattern" | "rivals">
): NounForm | null {
  const nouns = new Set(rows.map((row) => row.wordId));
  if (nouns.size !== 1) {
    return null;
  }
  const readings = new Set(
    rows.flatMap((row) =>
      slot.rivals.filter((grammar) => row.tags.includes(grammar))
    )
  );
  if (readings.size !== 1 || !readings.has(slot.pattern.case)) {
    return null;
  }
  return rows.find((row) => row.tags.includes(slot.pattern.case)) ?? null;
}

/** One question per head from its collocations, where one fits. */
async function collocationQuestions(
  ctx: Ctx,
  heads: readonly PoolWord[],
  enrichment: Map<number, Enrichment>
): Promise<ChoiceQuestion[]> {
  const { db, random } = ctx;
  const headForms = await formsById(
    db,
    heads.map((head) => head.id)
  );
  const slotsByHead = heads.map((head) => {
    const found = enrichment.get(head.id);
    const patterns = (found?.government ?? []).flatMap((text) => {
      const pattern = parsePattern(text);
      return pattern ? [pattern] : [];
    });
    return {
      head,
      slots: shuffled(found?.collocations ?? [], random).flatMap((phrase) =>
        caseSlots(head, headForms.get(head.id) ?? [], patterns, phrase)
      ),
    };
  });
  const lookup = await nounForms(
    db,
    slotsByHead.flatMap(({ slots }) => slots.map((slot) => bareOf(slot.token)))
  );
  const picks = slotsByHead.flatMap(({ head, slots }) => {
    for (const slot of slots) {
      const found = soleReading(lookup.get(bareOf(slot.token)) ?? [], slot);
      if (found) {
        return [{ found, head, slot }];
      }
    }
    return [];
  });
  const nounIds = picks.map((pick) => pick.found.wordId);
  const [forms, nouns] = await Promise.all([
    formsById(db, nounIds),
    wordsById(db, nounIds),
  ]);
  return picks.flatMap(({ found, head, slot }) => {
    const noun = nouns.get(found.wordId);
    const question =
      noun &&
      slotQuestion(
        head,
        slot,
        found,
        noun,
        forms.get(found.wordId) ?? [],
        random
      );
    return question ? [question] : [];
  });
}

const fits = (noun: Noun, slot: Pattern["slot"]) =>
  slot === "any" ||
  (slot === "person" ? noun.animate === true : noun.animate === false);

/** Pattern questions with a common noun, for heads without a collocation. */
async function fillerQuestions(
  ctx: Ctx,
  work: { head: PoolWord; pattern: Pattern }[]
): Promise<ChoiceQuestion[]> {
  const { db, pool, random } = ctx;
  // Studied nouns first; common ones fill in for a new learner.
  const common = await db
    .select({
      animate: word.animate,
      gloss: glossOf(word),
      id: word.id,
      lemma: word.lemma,
    })
    .from(word)
    .where(
      and(
        practiceWord,
        eq(word.pos, "noun"),
        isNotNull(word.animate),
        lte(word.frequencyRank, COMMON_NOUN_RANK)
      )
    )
    .orderBy(asc(word.frequencyRank))
    .limit(300);
  const candidates = [
    ...pool.filter((row) => row.pos === "noun").slice(0, 60),
    ...shuffled(common, random).slice(0, 60),
  ];
  const forms = await formsById(
    db,
    candidates.map((row) => row.id)
  );
  const nouns: Noun[] = candidates.flatMap((row) => {
    const rowForms = forms.get(row.id) ?? [];
    return caseForms(rowForms)
      ? [{ ...row, animate: row.animate, forms: rowForms }]
      : [];
  });
  const questions: ChoiceQuestion[] = [];
  let next = 0;
  for (const { head, pattern } of work.slice(0, CASE_SIZE * 2)) {
    const usable = nouns.filter((noun) => fits(noun, pattern.slot));
    // Rotate through the nouns so a round doesn't repeat one.
    const noun = usable[next % Math.max(usable.length, 1)];
    next += 1;
    const question = noun ? caseQuestion(head, pattern, noun, random) : null;
    if (question) {
      questions.push(question);
    }
    if (questions.length === CASE_SIZE) {
      break;
    }
  }
  return questions;
}

export async function caseRound(ctx: Ctx): Promise<PracticeRound> {
  const { db, pool, random } = ctx;
  const heads = pool.filter((row) => row.pos !== "noun");
  const enrichment = await enrichmentById(
    db,
    heads.map((row) => row.id)
  );
  const governed = heads.filter(
    (head) => (enrichment.get(head.id)?.government.length ?? 0) > 0
  );
  if (governed.length === 0) {
    return { kind: "quiz", questions: [] };
  }
  const found = await collocationQuestions(
    ctx,
    governed.slice(0, 60),
    enrichment
  );
  const questions = found.slice(0, CASE_SIZE);
  const asked = new Set(questions.map((question) => question.wordId));
  const work = governed.flatMap((head) => {
    const patterns = usablePatterns(
      enrichment.get(head.id)?.government ?? []
    ).filter((pattern) => head.pos === "prep" || pattern.slot === "person");
    const [pattern] = shuffled(patterns, random);
    return pattern && !asked.has(head.id) ? [{ head, pattern }] : [];
  });
  if (questions.length < CASE_SIZE && work.length > 0) {
    const filler = await fillerQuestions(ctx, work);
    questions.push(...filler.slice(0, CASE_SIZE - questions.length));
  }
  return { kind: "quiz", questions: shuffled(questions, random) };
}
