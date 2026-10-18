import type { Database } from "@rooted-ru/db";
import { wordForm } from "@rooted-ru/db/schema/content";
import type { SESSION_LENGTHS } from "@rooted-ru/db/schema/study";
import type {
  EngineConfig,
  LevelEstimate,
  WordState,
} from "@rooted-ru/study-engine";
import { inArray } from "drizzle-orm";

import { buildOptions, chunks, planInputs } from "./plan";
import { defaultProfile, loadProfile } from "./state";
import { cardWords, glossesFor } from "./view";
import type { CardWord } from "./view";

// The offline pack (plan step 11): everything a device needs to build and
// grade rounds for a week without a connection, using the same engine. It
// holds the words due in the next seven days, new words around the
// learner's level, each word's card, Check options and Type forms. Rounds
// studied from it come back through study.sync, where the server replays
// them and stays the authority. Free for everyone, like the rounds.

const DAY_MS = 86_400_000;
export const PACK_DAYS = 7;
/** New words either side of the frontier: a week of rounds and then some. */
const PACK_ABOVE = 70;
const PACK_BELOW = 30;
/** Words per buildOptions call, so each D1 batch stays small. */
const OPTIONS_CHUNK = 40;

export interface PackWord {
  wordId: number;
  confusableKeys?: readonly string[];
}

export interface OfflinePack {
  createdAt: Date;
  /** Rounds can be built from it until then. */
  until: Date;
  config: EngineConfig;
  level: LevelEstimate | null;
  recentRecall: number | null;
  sessionLength: (typeof SESSION_LENGTHS)[number];
  /** Type cards are a Premium extra; Listen cards need audio, so never. */
  variants: { listen: false; type: boolean };
  /** Words due in the next week, with their memory state. */
  due: (PackWord & { state: WordState })[];
  /** New words, in the planner's order. */
  candidates: (PackWord & { frequencyRank: number; queued: boolean })[];
  words: CardWord[];
  /** Check options per word: word ids in display order, its own among them. */
  options: Record<number, number[]>;
  /** First meanings of every option word. */
  glosses: Record<number, string | null>;
  /** Accepted forms per word, for grading Type cards. */
  forms: Record<number, string[]>;
}

async function optionsFor(
  db: Database,
  wordIds: number[]
): Promise<Record<number, number[]>> {
  const out: Record<number, number[]> = {};
  for (const part of chunks(wordIds, OPTIONS_CHUNK)) {
    // oxlint-disable-next-line no-await-in-loop -- keeps each batch small
    const options = await buildOptions(
      db,
      part.map((wordId) => ({ key: `pack:${wordId}`, wordId }))
    );
    for (const wordId of part) {
      const ids = options.get(`pack:${wordId}`);
      if (ids) {
        out[wordId] = ids;
      }
    }
  }
  return out;
}

async function formsFor(
  db: Database,
  wordIds: number[]
): Promise<Record<number, string[]>> {
  const parts = await Promise.all(
    chunks(wordIds).map((part) =>
      db
        .select({ form: wordForm.form, wordId: wordForm.wordId })
        .from(wordForm)
        .where(inArray(wordForm.wordId, part))
    )
  );
  const out: Record<number, string[]> = {};
  for (const row of parts.flat()) {
    (out[row.wordId] ??= []).push(row.form);
  }
  return out;
}

/** The learner's pack, built now. */
export async function offlinePack(
  db: Database,
  userId: string,
  now: Date,
  /** Whether the learner has Premium's extras right now. */
  extras: boolean
): Promise<OfflinePack> {
  const profile = (await loadProfile(db, userId)) ?? defaultProfile(userId);
  const inputs = await planInputs(db, profile, now, {
    above: PACK_ABOVE,
    below: PACK_BELOW,
    dueWithinMs: PACK_DAYS * DAY_MS,
  });
  const due = inputs.dueStates.map((row) => ({
    confusableKeys: row.confusableKeys,
    state: row.state,
    wordId: Number(row.wordId),
  }));
  const candidates = inputs.candidates.map((row) => ({
    confusableKeys: row.confusableKeys,
    frequencyRank: row.frequencyRank,
    queued: row.queued ?? false,
    wordId: Number(row.wordId),
  }));
  const ids = [
    ...new Set([...due, ...candidates].map((entry) => entry.wordId)),
  ];
  const type = extras && profile.typeAnswers;
  const reviews = due
    .filter((entry) => entry.state.phase === "review")
    .map((entry) => entry.wordId);
  const [words, options, forms] = await Promise.all([
    cardWords(db, userId, ids),
    optionsFor(db, ids),
    type ? formsFor(db, reviews) : Promise.resolve({}),
  ]);
  const optionIds = [...new Set(Object.values(options).flat())];
  const glosses = Object.fromEntries(await glossesFor(db, optionIds));
  return {
    candidates,
    config: inputs.config,
    createdAt: now,
    due,
    forms,
    glosses,
    level: inputs.level,
    options,
    recentRecall: inputs.recentRecall,
    sessionLength: profile.sessionLength,
    until: new Date(now.getTime() + PACK_DAYS * DAY_MS),
    variants: { listen: false, type },
    words,
  };
}
