import { stripStress } from "@rooted-ru/content";

import type { Ctx, PoolWord } from "./pool";
import { shuffled } from "./text";
import type { ChoiceQuestion, PracticeRound } from "./types";

// Gender sort: он, она or оно for a studied noun. The ending usually says;
// the exceptions are the point, so they come first.

export const GENDER_SIZE = 15;

const OPTIONS = ["он", "она́", "оно́"] as const;
const GENDERS = ["masculine", "feminine", "neuter"] as const;
type Gender = (typeof GENDERS)[number];

/** The gender the ending suggests, or null when it doesn't (-ь). */
export function genderByEnding(lemma: string): Gender | null {
  const bare = stripStress(lemma).toLowerCase();
  if (bare.endsWith("мя")) {
    return "neuter";
  }
  if (bare.endsWith("ь")) {
    return null;
  }
  if (/[ая]$/u.test(bare)) {
    return "feminine";
  }
  if (/[оеё]$/u.test(bare)) {
    return "neuter";
  }
  return "masculine";
}

const ENDING_NOTE: Record<Gender, string> = {
  feminine: "Nouns ending in -а or -я are usually feminine.",
  masculine: "Nouns ending in a consonant or -й are usually masculine.",
  neuter: "Nouns ending in -о, -е or -мя are usually neuter.",
};

/** The rule, or why this noun breaks it. */
export function genderNote(lemma: string, gender: Gender): string {
  const expected = genderByEnding(lemma);
  const bare = stripStress(lemma);
  if (expected === null) {
    return `Nouns ending in -ь can be either masculine or feminine; ${bare} is ${gender}.`;
  }
  if (expected === gender) {
    return ENDING_NOTE[gender];
  }
  return `An exception: ${ENDING_NOTE[expected].replace(".", "")}, but ${bare} is ${gender}.`;
}

export function genderQuestions(
  pool: readonly PoolWord[],
  random: () => number
): ChoiceQuestion[] {
  const nouns = pool.filter(
    (row): row is PoolWord & { gender: Gender } =>
      row.pos === "noun" && GENDERS.includes(row.gender as Gender)
  );
  const unusual = nouns.filter(
    (row) => genderByEnding(row.lemma) !== row.gender
  );
  const usual = nouns.filter((row) => genderByEnding(row.lemma) === row.gender);
  const picked = [
    ...shuffled(unusual, random).slice(0, Math.ceil(GENDER_SIZE / 2)),
    ...usual,
  ].slice(0, GENDER_SIZE);
  return shuffled(picked, random).map((row) => ({
    answers: [GENDERS.indexOf(row.gender)],
    en: row.gloss,
    explain: genderNote(row.lemma, row.gender),
    hint: null,
    kind: "choice",
    options: [...OPTIONS],
    ru: row.lemma,
    slug: row.slug,
    wordId: row.id,
  }));
}

export function genderRound(ctx: Ctx): Promise<PracticeRound> {
  return Promise.resolve({
    kind: "quiz",
    questions: genderQuestions(ctx.pool, ctx.random),
  });
}
