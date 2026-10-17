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

/** One question for a word: a form whose stress moves when there is one. */
export function stressQuestion(
  found: PoolWord,
  forms: readonly FormRow[],
  random: () => number
): StressQuestion | null {
  const base = stressTarget(found.lemma);
  const seen = new Set<string>();
  const moved: { form: FormRow; target: NonNullable<typeof base> }[] = [];
  for (const form of forms) {
    if (form.tags.some((tag) => RARE.has(tag))) {
      continue;
    }
    const target = stressTarget(form.form);
    const key = target ? wordKey(target.text) : "";
    if (!target || seen.has(key) || key === wordKey(found.lemma)) {
      continue;
    }
    seen.add(key);
    if (!base || syllable(target) !== syllable(base)) {
      moved.push({ form, target });
    }
  }
  const [pick] = shuffled(moved, random);
  const gloss = found.gloss ?? "";
  if (pick && (!base || random() < 0.7)) {
    const label = grammarLabel(pick.form.tags);
    return {
      ...pick.target,
      en: label ? `${gloss} · ${label}` : gloss,
      kind: "stress",
      slug: found.slug,
      wordId: found.id,
    };
  }
  if (!base) {
    return null;
  }
  return {
    ...base,
    en: gloss,
    kind: "stress",
    slug: found.slug,
    wordId: found.id,
  };
}

export async function stressRound(ctx: Ctx): Promise<PracticeRound> {
  const candidates = ctx.pool.slice(0, STRESS_SIZE * 4);
  const forms = await formsById(
    ctx.db,
    candidates.map((row) => row.id)
  );
  const questions: StressQuestion[] = [];
  for (const found of candidates) {
    const question = stressQuestion(
      found,
      forms.get(found.id) ?? [],
      ctx.random
    );
    if (question) {
      questions.push(question);
    }
    if (questions.length === STRESS_SIZE) {
      break;
    }
  }
  return { kind: "quiz", questions };
}
