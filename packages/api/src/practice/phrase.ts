import { enrichmentById } from "./enrichment";
import type { Ctx, PoolWord } from "./pool";
import { formsById } from "./pool";
import type { FormRow } from "./text";
import {
  caseLike,
  choices,
  findForm,
  shuffled,
  soleFormWith,
  tokens,
  withGap,
  wordKey,
} from "./text";
import { GAP } from "./types";
import type { ChoiceQuestion, PracticeRound } from "./types";

// Phrase builder: a common phrase with the studied word blanked ("приня́ть
// ___", "make a decision"), against other studied words of the same kind in
// the same form, so only the meaning decides.

export const PHRASE_SIZE = 10;
const WRONG = 3;

export interface Candidate {
  word: PoolWord;
  forms: FormRow[];
}

export function phraseQuestion(
  head: Candidate,
  phrase: { ru: string; en: string },
  others: readonly Candidate[],
  random: () => number
): ChoiceQuestion | null {
  const found = findForm(phrase.ru, head.word.lemma, head.forms);
  if (!found) {
    return null;
  }
  const right = found.token.text;
  const wrong: string[] = [];
  // Same gender first, so an adjective's ending doesn't give the answer away.
  const sameGender = (other: { word: PoolWord }) =>
    Number(other.word.gender === head.word.gender);
  const ordered = shuffled(others, random).toSorted(
    (a, b) => sameGender(b) - sameGender(a)
  );
  for (const other of ordered) {
    if (
      other.word.id === head.word.id ||
      other.word.pos !== head.word.pos ||
      // A word that also fits the phrase would make two right answers.
      tokens(phrase.ru).some(
        (token) => wordKey(token.text) === wordKey(other.word.lemma)
      )
    ) {
      continue;
    }
    const form = soleFormWith(other.word.lemma, other.forms, found.tagsets);
    if (form && wordKey(form) !== wordKey(right)) {
      wrong.push(caseLike(form, right));
    }
    if (wrong.length === WRONG) {
      break;
    }
  }
  if (wrong.length < WRONG) {
    return null;
  }
  const { answers, options } = choices([right], wrong, random);
  return {
    answers,
    en: phrase.en,
    explain: `${phrase.ru}: ${phrase.en}`,
    hint: null,
    kind: "choice",
    options,
    ru: withGap(phrase.ru, found.token, GAP),
    slug: head.word.slug,
    wordId: head.word.id,
  };
}

export async function phraseRound(ctx: Ctx): Promise<PracticeRound> {
  const { db, pool, random } = ctx;
  const candidates = pool.slice(0, 150);
  const [enrichment, forms] = await Promise.all([
    enrichmentById(
      db,
      candidates.map((row) => row.id)
    ),
    formsById(
      db,
      candidates.map((row) => row.id)
    ),
  ]);
  const all: Candidate[] = candidates.map((row) => ({
    forms: forms.get(row.id) ?? [],
    word: row,
  }));
  const questions: ChoiceQuestion[] = [];
  for (const head of all) {
    const phrases = shuffled(
      enrichment.get(head.word.id)?.collocations ?? [],
      random
    );
    for (const phrase of phrases) {
      const question = phraseQuestion(head, phrase, all, random);
      if (question) {
        questions.push(question);
        break;
      }
    }
    if (questions.length === PHRASE_SIZE) {
      break;
    }
  }
  return { kind: "quiz", questions };
}
