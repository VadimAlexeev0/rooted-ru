import { sentence, sentenceWord } from "@rooted-ru/db/schema/content";
import { and, asc, eq, inArray, lte } from "drizzle-orm";

import { notHiddenSentence } from "../ai/applied";
import { chunks } from "../study/plan";
import { enrichmentById } from "./enrichment";
import type { Ctx, PoolWord } from "./pool";
import { formsById, practiceSentence, wordsById } from "./pool";
import type { FormRow } from "./text";
import {
  caseLike,
  choices,
  findForm,
  shuffled,
  soleFormWith,
  withGap,
  wordKey,
} from "./text";
import { GAP } from "./types";
import type { ChoiceQuestion, PracticeRound } from "./types";

// Easily confused: a real example sentence with the studied word blanked,
// against the word learners mix it up with (в / на, знать / уметь). The
// AI's note on the difference shows after answering.

export const CONFUSABLE_SIZE = 10;
/** Short sentences only: the point is the word, not reading. */
const MAX_TOKENS = 12;
const SENTENCES_PER_WORD = 4;

export interface Example {
  ru: string;
  en: string;
}

export function confusableQuestion(
  head: { word: PoolWord; forms: FormRow[] },
  other: { lemma: string; forms: FormRow[] },
  note: string,
  example: Example,
  random: () => number
): ChoiceQuestion | null {
  const found = findForm(example.ru, head.word.lemma, head.forms);
  if (!found) {
    return null;
  }
  const right = found.token.text;
  const form = soleFormWith(other.lemma, other.forms, found.tagsets);
  if (!form || wordKey(form) === wordKey(right)) {
    return null;
  }
  const { answers, options } = choices(
    [right],
    [caseLike(form, right)],
    random
  );
  return {
    answers,
    en: example.en,
    explain: note,
    hint: null,
    kind: "choice",
    options,
    ru: withGap(example.ru, found.token, GAP),
    slug: head.word.slug,
    wordId: head.word.id,
  };
}

export async function confusableRound(ctx: Ctx): Promise<PracticeRound> {
  const { db, pool, random } = ctx;
  const candidates = pool.slice(0, 150);
  const enrichment = await enrichmentById(
    db,
    candidates.map((row) => row.id)
  );
  const work = candidates.flatMap((head) => {
    const [pick] = shuffled(enrichment.get(head.id)?.confusables ?? [], random);
    return pick ? [{ head, pick }] : [];
  });
  if (work.length === 0) {
    return { kind: "quiz", questions: [] };
  }
  const heads = work.slice(0, CONFUSABLE_SIZE * 2);
  const headIds = heads.map(({ head }) => head.id);
  const otherIds = heads.map(({ pick }) => pick.wordId);
  const [others, forms, examples] = await Promise.all([
    wordsById(db, otherIds),
    formsById(db, [...headIds, ...otherIds]),
    Promise.all(
      chunks(headIds).map((part) =>
        db
          .select({
            en: sentence.en,
            ru: sentence.ru,
            wordId: sentenceWord.wordId,
          })
          .from(sentenceWord)
          .innerJoin(
            sentence,
            and(
              eq(sentence.id, sentenceWord.sentenceId),
              eq(sentence.review, "approved"),
              lte(sentence.tokenCount, MAX_TOKENS)
            )
          )
          .where(
            and(
              inArray(sentenceWord.wordId, part),
              notHiddenSentence(sentenceWord.wordId, sentence.id),
              practiceSentence
            )
          )
          .orderBy(asc(sentence.tokenCount), asc(sentence.id))
      )
    ),
  ]);
  const byWord = new Map<number, Example[]>();
  for (const row of examples.flat()) {
    const list = byWord.get(row.wordId) ?? [];
    if (list.length < SENTENCES_PER_WORD * 3) {
      byWord.set(row.wordId, [...list, row]);
    }
  }
  const questions: ChoiceQuestion[] = [];
  for (const { head, pick } of heads) {
    const other = others.get(pick.wordId);
    if (!other) {
      continue;
    }
    const sentences = shuffled(byWord.get(head.id) ?? [], random).slice(
      0,
      SENTENCES_PER_WORD
    );
    for (const example of sentences) {
      const question = confusableQuestion(
        { forms: forms.get(head.id) ?? [], word: head },
        { forms: forms.get(other.id) ?? [], lemma: other.lemma },
        pick.note,
        example,
        random
      );
      if (question) {
        questions.push(question);
        break;
      }
    }
    if (questions.length === CONFUSABLE_SIZE) {
      break;
    }
  }
  return { kind: "quiz", questions };
}
