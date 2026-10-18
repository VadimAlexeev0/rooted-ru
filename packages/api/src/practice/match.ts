import { root, word, wordRoot } from "@rooted-ru/db/schema/content";
import { and, asc, eq, inArray } from "drizzle-orm";

import { glossOf } from "../gloss";
import { chunks } from "../study/plan";
import type { Ctx, PoolWord } from "./pool";
import { shuffled } from "./text";
import type { MatchBoard, MatchPair, PracticeRound } from "./types";

// Match boards: words paired with their meanings. Plain Match deals studied
// words; Root families deals the words that grow from one root.

/** Pairs per board. */
export const BOARD_SIZE = 5;
/** Boards per round. */
export const BOARDS = 3;
/** Fewer pairs than this and a board isn't worth playing. */
export const BOARD_MIN = 3;

const glossKey = (gloss: string) => gloss.trim().toLowerCase();

/**
 * Up to BOARDS boards of studied words, each pair with a meaning no other
 * pair in the round shares. Empty when there isn't one board's worth.
 */
export function matchBoards(pool: readonly PoolWord[]): MatchBoard[] {
  const glosses = new Set<string>();
  const pairs: MatchPair[] = [];
  for (const found of pool) {
    const key = found.gloss ? glossKey(found.gloss) : "";
    if (!found.gloss || !key || glosses.has(key)) {
      continue;
    }
    glosses.add(key);
    pairs.push({
      gloss: found.gloss,
      lemma: found.lemma,
      slug: found.slug,
      wordId: found.id,
    });
    if (pairs.length === BOARD_SIZE * BOARDS) {
      break;
    }
  }
  const boards: MatchBoard[] = [];
  for (let at = 0; at < pairs.length; at += BOARD_SIZE) {
    const board = pairs.slice(at, at + BOARD_SIZE);
    if (board.length >= BOARD_MIN) {
      boards.push({ heading: null, pairs: board });
    }
  }
  return boards;
}

export function matchRound(ctx: Ctx): Promise<PracticeRound> {
  return Promise.resolve({ boards: matchBoards(ctx.pool), kind: "match" });
}

export interface FamilyRow {
  rootId: number;
  root: string;
  wordId: number;
  slug: string;
  lemma: string;
  gloss: string | null;
}

/**
 * Root boards: per root, up to BOARD_SIZE family words with distinct
 * meanings, the studied ones first. Roots with fewer than BOARD_MIN + 1
 * such words are skipped: three words don't show a family.
 */
export function rootBoards(
  rootOrder: readonly number[],
  family: readonly FamilyRow[],
  studied: ReadonlySet<number>,
  random: () => number
): MatchBoard[] {
  const byRoot = new Map<number, FamilyRow[]>();
  for (const row of family) {
    byRoot.set(row.rootId, [...(byRoot.get(row.rootId) ?? []), row]);
  }
  const boards: MatchBoard[] = [];
  const used = new Set<number>();
  for (const rootId of rootOrder) {
    const members = byRoot.get(rootId) ?? [];
    const ordered = [
      ...members.filter((row) => studied.has(row.wordId)),
      ...shuffled(
        members.filter((row) => !studied.has(row.wordId)),
        random
      ),
    ];
    const glosses = new Set<string>();
    const pairs: MatchPair[] = [];
    for (const row of ordered) {
      const key = row.gloss ? glossKey(row.gloss) : "";
      if (!row.gloss || !key || glosses.has(key) || used.has(row.wordId)) {
        continue;
      }
      glosses.add(key);
      pairs.push({
        gloss: row.gloss,
        lemma: row.lemma,
        slug: row.slug,
        wordId: row.wordId,
      });
      if (pairs.length === BOARD_SIZE) {
        break;
      }
    }
    if (pairs.length > BOARD_MIN) {
      for (const pair of pairs) {
        used.add(pair.wordId);
      }
      boards.push({ heading: members[0]?.root ?? null, pairs });
    }
    if (boards.length === BOARDS) {
      break;
    }
  }
  return boards;
}

export async function rootsRound(ctx: Ctx): Promise<PracticeRound> {
  const { db, pool, random } = ctx;
  const ids = pool.map((row) => row.id);
  const linkRows = await Promise.all(
    chunks(ids).map((part) =>
      db
        .select({ rootId: wordRoot.rootId, wordId: wordRoot.wordId })
        .from(wordRoot)
        .innerJoin(
          root,
          and(eq(root.id, wordRoot.rootId), eq(root.review, "approved"))
        )
        .where(
          and(inArray(wordRoot.wordId, part), eq(wordRoot.review, "approved"))
        )
    )
  );
  const links = linkRows.flat();
  // Roots in pool order: the words the learner is still learning lead.
  const rank = new Map(ids.map((id, index) => [id, index]));
  const rootOrder = [
    ...new Set(
      links
        .toSorted(
          (a, b) => (rank.get(a.wordId) ?? 0) - (rank.get(b.wordId) ?? 0)
        )
        .map((link) => link.rootId)
    ),
  ].slice(0, 12);
  if (rootOrder.length === 0) {
    return { boards: [], kind: "match" };
  }
  const family = await db
    .select({
      gloss: glossOf(word),
      lemma: word.lemma,
      root: root.root,
      rootId: wordRoot.rootId,
      slug: word.slug,
      wordId: word.id,
    })
    .from(wordRoot)
    .innerJoin(root, eq(root.id, wordRoot.rootId))
    .innerJoin(
      word,
      and(eq(word.id, wordRoot.wordId), eq(word.review, "approved"))
    )
    .where(
      and(inArray(wordRoot.rootId, rootOrder), eq(wordRoot.review, "approved"))
    )
    .orderBy(asc(word.frequencyRank), asc(word.id));
  return {
    boards: rootBoards(rootOrder, family, new Set(ids), random),
    kind: "match",
  };
}
