import { word } from "@rooted-ru/db/schema/content";
import { and, asc, eq, isNotNull, lte } from "drizzle-orm";

import { glossOf } from "../gloss";
import { approvedWord } from "../study/plan";
import { enrichmentById } from "./enrichment";
import type { Ctx, PoolWord } from "./pool";
import { formsById } from "./pool";
import type { FormRow } from "./text";
import { choices, shuffled, wordKey } from "./text";
import { GAP } from "./types";
import type { ChoiceQuestion, PracticeRound } from "./types";

// Case trainer: a studied verb or preposition's pattern with a gap, and one
// noun in a few cases. Built from the AI's government patterns, e.g.
// "помога́ть кому́ (+ dative)", and the noun's inflection table.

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

const PATTERN =
  /^(?<lead>[^(]+?)\s*\(\s*\+\s*(?<case>[a-z]+)\s*(?::\s*(?<note>[^)]*))?\)\s*$/u;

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
  return {
    answers,
    en: [head.gloss, pattern.note].filter(Boolean).join(" · ") || null,
    explain: `${head.lemma} takes the ${pattern.case}: ${pattern.ru.replace(GAP, right)}.`,
    hint: `Use ${noun.lemma}${noun.gloss ? ` (${noun.gloss})` : ""}`,
    kind: "choice",
    options,
    ru: pattern.ru,
    slug: head.slug,
    wordId: head.id,
  };
}

const fits = (noun: Noun, slot: Pattern["slot"]) =>
  slot === "any" ||
  (slot === "person" ? noun.animate === true : noun.animate === false);

export async function caseRound(ctx: Ctx): Promise<PracticeRound> {
  const { db, pool, random } = ctx;
  const heads = pool.filter((row) => row.pos !== "noun");
  const enrichment = await enrichmentById(
    db,
    heads.map((row) => row.id)
  );
  const work = heads.flatMap((head) => {
    const patterns = usablePatterns(enrichment.get(head.id)?.government ?? []);
    const [pattern] = shuffled(patterns, random);
    return pattern ? [{ head, pattern }] : [];
  });
  if (work.length === 0) {
    return { kind: "quiz", questions: [] };
  }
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
        approvedWord,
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
  return { kind: "quiz", questions };
}
