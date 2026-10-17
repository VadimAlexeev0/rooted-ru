// The AI notes on word detail (plan M9), as web and native both show them.
// The server sends the word's live enrichment; these decide the wording and
// which meanings sit behind "More meanings".

import { isGrammarHeading } from "@rooted-ru/content";

/** Register labels shown beside a headword. Neutral words get none. */
const REGISTER_LABELS: Record<string, string> = {
  bookish: "bookish",
  dated: "dated",
  formal: "formal",
  informal: "informal",
  mat: "obscene",
  offensive: "offensive",
  slang: "slang",
  vulgar: "vulgar",
};

/** "informal", "obscene"…, or null for a neutral (or unknown) register. */
export function registerLabel(register: string | null | undefined) {
  return register ? (REGISTER_LABELS[register] ?? null) : null;
}

/** Registers worth a warning tint: words a learner may not want to say. */
export function isStrongRegister(register: string | null | undefined) {
  return (
    register === "vulgar" || register === "mat" || register === "offensive"
  );
}

interface RankedSense {
  gloss: string;
  rank: "core" | "useful" | "rare" | null;
}

/**
 * The meanings to show, most useful first, and the rare ones to fold away.
 * Once the AI has ranked them, Wiktionary's case headings ("[with
 * accusative]") no longer sit above the meanings they belong to, so they
 * go: case government says it instead.
 */
export function splitMeanings<T extends RankedSense>(
  senses: readonly T[]
): { shown: T[]; rare: T[] } {
  const ranked = senses.some((sense) => sense.rank !== null);
  const shown: T[] = [];
  const rare: T[] = [];
  for (const sense of senses) {
    if (ranked && isGrammarHeading(sense.gloss)) {
      continue;
    }
    if (sense.rank === "rare") {
      rare.push(sense);
    } else {
      shown.push(sense);
    }
  }
  // Never fold every meaning away.
  if (shown.length === 0) {
    return { rare: [], shown: rare };
  }
  return { rare, shown };
}

/** CEFR levels in order. Display and filtering only: never study pacing. */
export const CEFR_ORDER = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_ORDER)[number];

/** The levels present among a set's words, easiest first. */
export function levelsIn(words: readonly { cefr: string | null }[]) {
  const present = new Set(words.map((w) => w.cefr));
  return CEFR_ORDER.filter((level) => present.has(level));
}
