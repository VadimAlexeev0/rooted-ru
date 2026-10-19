import { isGrammarHeading, shortGloss } from "@rooted-ru/content";
import type { Database } from "@rooted-ru/db";
import {
  sense,
  sentence,
  sentenceWord,
  word,
  wordForm,
  wordRoot,
} from "@rooted-ru/db/schema/content";
import type { studySession } from "@rooted-ru/db/schema/study";
import { studySessionCard, userWordState } from "@rooted-ru/db/schema/study";
import { defaultConfig } from "@rooted-ru/study-engine";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

import {
  isCardSentence,
  learnerGloss,
  notHiddenSentence,
  senseRankOrder,
  wordEmoji,
} from "../ai/applied";
import { sentenceAudioKey, wordAudioKey } from "../ai/audio";
import { glossOf } from "../gloss";
import { chunks } from "./plan";

/** Senses shown on a card; word detail has the rest. */
const CARD_SENSES = 3;

export type SessionRow = typeof studySession.$inferSelect;
export type CardRow = typeof studySessionCard.$inferSelect;

/** A Check or Listen option: the meaning to pick. */
export interface CardOption {
  gloss: string | null;
}

export interface CardView {
  seq: number;
  /** Display order; a repeat added mid-session slots in by this. */
  sortKey: number;
  prompt: CardRow["prompt"];
  source: CardRow["source"];
  wordId: number;
  answered: boolean;
  /** Check cards only: the meanings to pick from, in display order. */
  options: CardOption[] | null;
  /**
   * Check and Listen cards: the right option, so the device shows the
   * result the moment one is picked. The server still grades the answer.
   */
  correctOption: number | null;
  /** Type cards: the word's forms, for grading a typed answer on the device. */
  forms: string[] | null;
}

/** What a card needs to show its word. */
export interface CardWord {
  id: number;
  slug: string;
  lemma: string;
  translit: string;
  pos: string;
  gender: string | null;
  aspect: string | null;
  animate: boolean | null;
  /** The AI's emoji for the word (plan M9), when it has a clear one. */
  emoji: string | null;
  /** Most useful first; rare meanings only when there is nothing else. */
  senses: string[];
  /** Recorded headword (plan M9), as a key under the server's /audio/. */
  audio: string | null;
  example: { ru: string; en: string; audio: string | null } | null;
  /**
   * A word from the same root family that the learner already knows, for the
   * Intro card's "Same root as вы́ход (exit), which you know" (spec §6.4).
   */
  knownRelative: { slug: string; lemma: string; gloss: string | null } | null;
  /**
   * Forgotten so often that plain repetition isn't working: the card offers
   * the word's notes and the choice to pause it.
   */
  leech: boolean;
}

export interface SessionView {
  id: string;
  status: SessionRow["status"];
  expiresAt: Date;
  localDate: string;
  plannedCards: number;
  cards: CardView[];
  words: CardWord[];
}

/** Session cards in display order. */
export const loadCards = (db: Database, sessionId: string) =>
  db
    .select()
    .from(studySessionCard)
    .where(eq(studySessionCard.sessionId, sessionId))
    .orderBy(asc(studySessionCard.sortKey));

/** First glosses for words, e.g. option meanings. */
export async function glossesFor(
  db: Database,
  wordIds: number[]
): Promise<Map<number, string | null>> {
  const parts = await Promise.all(
    chunks(wordIds).map((part) =>
      db
        .select({ gloss: glossOf(word), id: word.id })
        .from(word)
        .where(inArray(word.id, part))
    )
  );
  const rows = parts.flat();
  return new Map(rows.map((row) => [row.id, row.gloss]));
}

/** Accepted forms per word, for grading Type cards. */
export async function formsFor(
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

/** The right option's place in a card's options, or null without one. */
export const correctOptionOf = (
  options: number[] | null,
  wordId: number
): number | null => {
  const at = options?.indexOf(wordId) ?? -1;
  return at === -1 ? null : at;
};

export function cardView(
  card: CardRow,
  glosses: Map<number, string | null>,
  forms: Record<number, string[]> = {}
): CardView {
  return {
    answered: card.answeredAt !== null,
    correctOption: correctOptionOf(card.options, card.wordId),
    forms: card.prompt === "type" ? (forms[card.wordId] ?? []) : null,
    options:
      card.options?.map((wordId) => ({
        gloss: glosses.get(wordId) ?? null,
      })) ?? null,
    prompt: card.prompt,
    seq: card.seq,
    sortKey: card.sortKey,
    source: card.source,
    wordId: card.wordId,
  };
}

/** The sort key `senseRankOrder` gives a rare sense. */
const RARE = 2;

/**
 * Card-sized meanings in display order: grammar headings dropped, rare
 * meanings only when the word has nothing else, no repeats.
 */
export function cardSenses(senses: { gloss: string; rank: number }[]) {
  const meanings = senses.filter((s) => !isGrammarHeading(s.gloss));
  const common = meanings.filter((s) => s.rank < RARE);
  const pool = common.length > 0 ? common : meanings;
  return [...new Set(pool.map((s) => shortGloss(s.gloss)))].slice(
    0,
    CARD_SENSES
  );
}

export async function cardWords(
  db: Database,
  userId: string,
  wordIds: number[]
): Promise<CardWord[]> {
  const relative = alias(word, "relative");
  const own = alias(wordRoot, "own");
  const family = alias(wordRoot, "family");
  const out: CardWord[] = [];
  for (const part of chunks(wordIds)) {
    // oxlint-disable-next-line no-await-in-loop -- one batch per chunk of ids
    const [words, senses, examples, relatives, lapses] = await db.batch([
      db
        .select({
          animate: word.animate,
          aspect: word.aspect,
          audio: wordAudioKey(sql`${word}.id`),
          emoji: wordEmoji(sql`${word}.id`),
          gender: word.gender,
          id: word.id,
          lemma: word.lemma,
          pos: word.pos,
          slug: word.slug,
          translit: word.translit,
        })
        .from(word)
        .where(inArray(word.id, part)),
      db
        .select({
          // Single-table select: drizzle renders columns unqualified, so name
          // the table for the correlated subquery.
          gloss: learnerGloss(
            sql`${sense}.word_id`,
            sql`${sense}.position`,
            sql`${sense}.gloss`
          ),
          rank: senseRankOrder(sql`${sense}.word_id`, sql`${sense}.position`),
          wordId: sense.wordId,
        })
        .from(sense)
        .where(inArray(sense.wordId, part))
        // Core meanings first once the AI ranked them, else dictionary order.
        .orderBy(
          asc(sense.wordId),
          senseRankOrder(sql`${sense}.word_id`, sql`${sense}.position`),
          asc(sense.position)
        ),
      db
        .select({
          audio: sentenceAudioKey(sentence.id),
          en: sentence.en,
          ru: sentence.ru,
          wordId: sentenceWord.wordId,
        })
        .from(sentenceWord)
        .innerJoin(
          sentence,
          and(
            eq(sentence.id, sentenceWord.sentenceId),
            eq(sentence.review, "approved")
          )
        )
        .where(
          and(
            inArray(sentenceWord.wordId, part),
            notHiddenSentence(sentenceWord.wordId, sentence.id)
          )
        )
        .orderBy(
          desc(isCardSentence(sentenceWord.wordId, sentence.id)),
          sql`${sentence.sourceId} = 'tatoeba' desc`,
          asc(sentence.maxRank),
          asc(sentence.id)
        ),
      db
        .select({
          gloss: glossOf(relative),
          lemma: relative.lemma,
          slug: relative.slug,
          wordId: own.wordId,
        })
        .from(own)
        .innerJoin(
          family,
          and(
            eq(family.rootId, own.rootId),
            ne(family.wordId, own.wordId),
            eq(family.review, "approved")
          )
        )
        .innerJoin(
          userWordState,
          and(
            eq(userWordState.wordId, family.wordId),
            eq(userWordState.userId, userId),
            eq(userWordState.phase, "review")
          )
        )
        .innerJoin(
          relative,
          and(eq(relative.id, family.wordId), eq(relative.review, "approved"))
        )
        .where(and(inArray(own.wordId, part), eq(own.review, "approved")))
        .orderBy(desc(userWordState.stability)),
      db
        .select({ lapses: userWordState.lapses, wordId: userWordState.wordId })
        .from(userWordState)
        .where(
          and(
            eq(userWordState.userId, userId),
            inArray(userWordState.wordId, part)
          )
        ),
    ]);
    const leeches = new Set(
      lapses
        .filter((row) => row.lapses >= defaultConfig.leechLapses)
        .map((row) => row.wordId)
    );
    for (const row of words) {
      const example = examples.find((e) => e.wordId === row.id);
      const known = relatives.find((r) => r.wordId === row.id);
      out.push({
        ...row,
        example: example
          ? { audio: example.audio, en: example.en, ru: example.ru }
          : null,
        knownRelative: known
          ? { gloss: known.gloss, lemma: known.lemma, slug: known.slug }
          : null,
        leech: leeches.has(row.id),
        // Card-sized; word detail has the full definitions.
        senses: cardSenses(senses.filter((s) => s.wordId === row.id)),
      });
    }
  }
  return out;
}

export async function sessionView(
  db: Database,
  session: SessionRow
): Promise<SessionView> {
  const cards = await loadCards(db, session.id);
  const optionIds = cards.flatMap((card) => card.options ?? []);
  const wordIds = [...new Set(cards.map((card) => card.wordId))];
  const typed = [
    ...new Set(
      cards.filter((card) => card.prompt === "type").map((card) => card.wordId)
    ),
  ];
  const [glosses, words, forms] = await Promise.all([
    glossesFor(db, [...new Set(optionIds)]),
    cardWords(db, session.userId, wordIds),
    typed.length > 0 ? formsFor(db, typed) : Promise.resolve({}),
  ]);
  return {
    cards: cards.map((card) => cardView(card, glosses, forms)),
    expiresAt: session.expiresAt,
    id: session.id,
    localDate: session.localDate,
    plannedCards: session.plannedCards,
    status: session.status,
    words,
  };
}
