import type { Ctx, PoolWord } from "./pool";
import { formsById } from "./pool";
import type { FormRow } from "./text";
import { shuffled, stressTarget, wordKey } from "./text";
import type { PracticeRound, StressQuestion } from "./types";

// Tap the stress: a studied word, or one of its forms, without its stress
// mark. Forms whose stress moves away from the lemma's syllable come first:
// that's where learners slip (рука́, but ру́ку).

export const STRESS_SIZE = 10;

const GRAMMAR = new Set([
  "nominative",
  "genitive",
  "dative",
  "accusative",
  "instrumental",
  "prepositional",
  "singular",
  "plural",
  "past",
  "present",
  "future",
  "imperative",
  "masculine",
  "feminine",
  "neuter",
  "first-person",
  "second-person",
  "third-person",
  "short-form",
  "comparative",
]);

/** Forms too rare or too odd to drill: participles, variants, poetic. */
const RARE = new Set([
  "participle",
  "adverbial",
  "active",
  "passive",
  "superlative",
  "possessive",
  "partitive",
  "poetic",
  "uncommon",
  "colloquial",
  "proscribed",
]);

/** "accusative singular" from a form's tags. */
export function grammarLabel(tags: readonly string[]): string {
  return tags
    .filter((tag) => GRAMMAR.has(tag))
    .map((tag) => tag.replace("-", " "))
    .join(" ");
}

/** The syllable a target stresses, counted from the start. */
const syllable = (target: { vowels: number[]; answers: number[] }) =>
  target.vowels.indexOf(target.answers[0] ?? -1);

const question = (
  found: PoolWord,
  target: NonNullable<ReturnType<typeof stressTarget>>,
  tags: readonly string[]
): StressQuestion => {
  const gloss = found.gloss ?? "";
  const label = grammarLabel(tags);
  return {
    ...target,
    en: label ? `${gloss} · ${label}` : gloss,
    kind: "stress",
    slug: found.slug,
    wordId: found.id,
  };
};

/**
 * A word's questions: its forms whose stress moves off the lemma's
 * syllable (ру́ку for рука́), and the lemma itself.
 */
export function stressOptions(
  found: PoolWord,
  forms: readonly FormRow[]
): { moved: StressQuestion[]; lemma: StressQuestion | null } {
  const base = stressTarget(found.lemma);
  const seen = new Set<string>([wordKey(found.lemma)]);
  const moved: StressQuestion[] = [];
  for (const form of forms) {
    if (form.tags.some((tag) => RARE.has(tag))) {
      continue;
    }
    const target = stressTarget(form.form);
    const key = target ? wordKey(target.text) : "";
    if (!target || seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (!base || syllable(target) !== syllable(base)) {
      moved.push(question(found, target, form.tags));
    }
  }
  return { lemma: base ? question(found, base, []) : null, moved };
}

/** One question for a word: a form whose stress moves when there is one. */
export function stressQuestion(
  found: PoolWord,
  forms: readonly FormRow[],
  random: () => number
): StressQuestion | null {
  const { lemma, moved } = stressOptions(found, forms);
  const [pick] = shuffled(moved, random);
  return pick && (!lemma || random() < 0.7) ? pick : lemma;
}

/** How many of a round's questions are lemmas, at most. */
const LEMMAS = 3;

/**
 * Ten questions, mostly forms whose stress moves, since that's what the
 * dictionary form doesn't teach; lemmas fill in for words with fixed stress.
 */
export async function stressRound(ctx: Ctx): Promise<PracticeRound> {
  const { db, pool, random } = ctx;
  const candidates = pool.slice(0, STRESS_SIZE * 8);
  const forms = await formsById(
    db,
    candidates.map((row) => row.id)
  );
  const moved: StressQuestion[] = [];
  const lemmas: StressQuestion[] = [];
  for (const found of candidates) {
    const options = stressOptions(found, forms.get(found.id) ?? []);
    const [pick] = shuffled(options.moved, random);
    if (pick) {
      moved.push(pick);
    } else if (options.lemma) {
      lemmas.push(options.lemma);
    }
  }
  const take = Math.min(
    moved.length,
    STRESS_SIZE - Math.min(LEMMAS, lemmas.length)
  );
  const questions = [
    ...moved.slice(0, take),
    ...lemmas.slice(0, STRESS_SIZE - take),
  ];
  return { kind: "quiz", questions: shuffled(questions, random) };
}
