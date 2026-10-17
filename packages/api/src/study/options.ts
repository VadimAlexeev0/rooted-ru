import { isLookalike } from "@rooted-ru/content";

// Multiple-choice options for Check cards (product spec §4.2): the target's
// meaning plus up to three distractors with the same part of speech and a
// similar frequency, never a lookalike of the target or a word from its root
// family, so a correct pick shows the learner knows the word.

export const OPTION_COUNT = 4;
/** Distractors are drawn at random from this many nearest candidates. */
const NEAREST = 12;

export interface OptionWord {
  id: number;
  bare: string;
  frequencyRank: number;
  gloss: string | null;
}

const MODULUS = 2_147_483_647;

/**
 * A small deterministic generator (Park–Miller), so the same card always gets
 * the same options and a retried request can't reshuffle them.
 */
export function seededRandom(seed: string): () => number {
  let state = 1;
  for (const char of seed) {
    state = (state * 31 + (char.codePointAt(0) ?? 0)) % MODULUS;
  }
  if (state === 0) {
    state = 1;
  }
  return () => {
    state = (state * 48_271) % MODULUS;
    return (state - 1) / (MODULUS - 1);
  };
}

/**
 * The separate meanings in a gloss, normalised: "for, after" is "for" and
 * "after", "to read" is "read" and "oh!" is "oh". Two options that share one read as the
 * same answer.
 */
export function glossMeanings(gloss: string | null): string[] {
  return (gloss ?? "")
    .toLowerCase()
    .replaceAll(/\([^)]*\)/gu, " ")
    .split(/[,;/]/u)
    .map((part) =>
      part
        .trim()
        .replaceAll(/[!?.…]/gu, "")
        .replace(/^(?:to|a|an|the) /u, "")
        .replaceAll(/\s+/gu, " ")
    )
    .filter(Boolean);
}

/**
 * Picks the option word ids for a Check, the target included, in display
 * order. `pool` holds candidate distractors already filtered on part of
 * speech, approval and root family. Returns fewer than four options only when
 * the pool is that small.
 */
export function pickOptions(
  target: OptionWord,
  pool: readonly OptionWord[],
  seed: string
): number[] {
  const random = seededRandom(seed);
  const glosses = new Set(glossMeanings(target.gloss));
  const overlaps = (gloss: string | null) =>
    glossMeanings(gloss).some((meaning) => glosses.has(meaning));
  const nearest = pool
    .filter(
      (word) =>
        word.id !== target.id &&
        word.gloss !== null &&
        !overlaps(word.gloss) &&
        !isLookalike(word.bare, target.bare)
    )
    .toSorted(
      (a, b) =>
        Math.abs(a.frequencyRank - target.frequencyRank) -
          Math.abs(b.frequencyRank - target.frequencyRank) || a.id - b.id
    )
    .slice(0, NEAREST);

  const picked: OptionWord[] = [];
  const remaining = [...nearest];
  while (picked.length < OPTION_COUNT - 1 && remaining.length > 0) {
    const [candidate] = remaining.splice(
      Math.floor(random() * remaining.length),
      1
    );
    if (
      candidate &&
      !overlaps(candidate.gloss) &&
      !picked.some((p) => isLookalike(p.bare, candidate.bare))
    ) {
      for (const meaning of glossMeanings(candidate.gloss)) {
        glosses.add(meaning);
      }
      picked.push(candidate);
    }
  }

  const ids = picked.map((word) => word.id);
  ids.splice(Math.floor(random() * (ids.length + 1)), 0, target.id);
  return ids;
}
