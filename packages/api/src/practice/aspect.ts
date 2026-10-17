import { word, wordRelation } from "@rooted-ru/db/schema/content";
import { and, eq, inArray } from "drizzle-orm";

import { chunks } from "../study/plan";
import type { Ctx, PoolWord } from "./pool";
import { practiceWord } from "./pool";
import { choices, shuffled, wordKey } from "./text";
import type { ChoiceQuestion, PracticeRound } from "./types";

// Aspect partners: a studied verb, then pick its partner of the other
// aspect (де́лать → сде́лать). The wrong options are verbs of that aspect
// that look alike, so the learner has to know the pair.

export const ASPECT_SIZE = 10;
const WRONG = 3;

type Aspect = "imperfective" | "perfective";

export interface Verb {
  id: number;
  lemma: string;
  aspect: string | null;
}

/** How alike two verbs look: the shared start, then the shared ending. */
function likeness(a: string, b: string): number {
  let start = 0;
  while (start < a.length && a[start] === b[start]) {
    start += 1;
  }
  let end = 0;
  while (end < a.length && a.at(-1 - end) === b.at(-1 - end)) {
    end += 1;
  }
  return start * 2 + end;
}

const OTHER_ASPECT: Partial<Record<string, Aspect>> = {
  imperfective: "perfective",
  perfective: "imperfective",
};

export function aspectQuestion(
  head: PoolWord,
  partners: readonly Verb[],
  verbs: readonly Verb[],
  random: () => number
): ChoiceQuestion | null {
  const target = OTHER_ASPECT[head.aspect ?? ""] ?? null;
  const right = partners.filter((verb) => verb.aspect === target);
  const [partner] = shuffled(right, random);
  if (!target || !partner) {
    return null;
  }
  const taken = new Set([head, ...right].map((verb) => wordKey(verb.lemma)));
  const key = wordKey(partner.lemma);
  const wrong = shuffled(
    verbs.filter(
      (verb) => verb.aspect === target && !taken.has(wordKey(verb.lemma))
    ),
    random
  )
    .map((verb) => ({ likeness: likeness(wordKey(verb.lemma), key), verb }))
    .toSorted((a, b) => b.likeness - a.likeness)
    .slice(0, WRONG)
    .map(({ verb }) => verb.lemma);
  if (wrong.length < WRONG) {
    return null;
  }
  const { answers, options } = choices([partner.lemma], wrong, random);
  return {
    answers,
    en: head.gloss,
    explain: `${head.lemma} (${head.aspect}) and ${partner.lemma} (${target}) are a pair.`,
    hint: `Its ${target} partner`,
    kind: "choice",
    options,
    ru: head.lemma,
    slug: head.slug,
    wordId: head.id,
  };
}

export async function aspectRound(ctx: Ctx): Promise<PracticeRound> {
  const { db, pool, random } = ctx;
  const heads = pool.filter(
    (row) =>
      row.pos === "verb" &&
      (row.aspect === "imperfective" || row.aspect === "perfective")
  );
  if (heads.length === 0) {
    return { kind: "quiz", questions: [] };
  }
  const partnerRows = await Promise.all(
    chunks(heads.map((row) => row.id)).map((part) =>
      db
        .select({
          aspect: word.aspect,
          id: word.id,
          lemma: word.lemma,
          of: wordRelation.wordId,
        })
        .from(wordRelation)
        .innerJoin(
          word,
          and(eq(word.id, wordRelation.relatedWordId), practiceWord)
        )
        .where(
          and(
            inArray(wordRelation.wordId, part),
            eq(wordRelation.kind, "aspect_partner")
          )
        )
    )
  );
  const partner = partnerRows.flat();
  const verbs = await db
    .select({ aspect: word.aspect, id: word.id, lemma: word.lemma })
    .from(word)
    .where(and(practiceWord, eq(word.pos, "verb")));
  const questions: ChoiceQuestion[] = [];
  for (const head of heads) {
    const question = aspectQuestion(
      head,
      partner.filter((row) => row.of === head.id),
      verbs,
      random
    );
    if (question) {
      questions.push(question);
    }
    if (questions.length === ASPECT_SIZE) {
      break;
    }
  }
  return { kind: "quiz", questions };
}
