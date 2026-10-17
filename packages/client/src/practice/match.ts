// The Match game shared by web and native (product spec §7.10): Russian words
// on one side, meanings on the other, tap one of each to pair them. A pure
// reducer, like the study session, so both clients behave the same.

import type { MatchBoard, MatchPair } from "@rooted-ru/api/practice/types";

export interface MatchWord {
  id: number;
  lemma: string;
  gloss: string;
}

export type MatchSide = "word" | "meaning";

export interface MatchState {
  words: MatchWord[];
  /** Word ids in the order each column shows them. */
  wordOrder: number[];
  meaningOrder: number[];
  selected: { side: MatchSide; id: number } | null;
  /** Matched word ids, in the order they were matched. */
  matched: number[];
  /** Wrong pairs each word was part of. */
  misses: Record<number, number>;
  /** The latest wrong pair, shown until the next pick. */
  wrong: { wordId: number; meaningId: number } | null;
  startedAt: number;
  /** When each word was matched, for its duration. */
  matchedAt: Record<number, number>;
  finishedAt: number | null;
}

export interface MatchAction {
  type: "pick";
  side: MatchSide;
  id: number;
  at: number;
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [out[index], out[other]] = [out[other] as T, out[index] as T];
  }
  return out;
}

export function newMatch(
  words: readonly MatchWord[],
  at: number,
  random: () => number = Math.random
): MatchState {
  const ids = words.map((w) => w.id);
  let meaningOrder = shuffle(ids, random);
  // Never line every meaning up beside its own word.
  if (ids.length > 1 && meaningOrder.every((id, index) => id === ids[index])) {
    meaningOrder = [...ids.slice(1), ids[0] as number];
  }
  return {
    finishedAt: null,
    matched: [],
    matchedAt: {},
    meaningOrder,
    misses: {},
    selected: null,
    startedAt: at,
    wordOrder: ids,
    words: [...words],
    wrong: null,
  };
}

export function matchReducer(
  state: MatchState,
  action: MatchAction
): MatchState {
  const { at, id, side } = action;
  if (state.finishedAt !== null || state.matched.includes(id)) {
    return state;
  }
  const { selected } = state;
  if (!selected || selected.side === side) {
    // Tapping the selected tile again clears it; another tile on the same
    // side moves the selection.
    const same = selected?.side === side && selected.id === id;
    return { ...state, selected: same ? null : { id, side }, wrong: null };
  }
  const wordId = side === "word" ? id : selected.id;
  const meaningId = side === "meaning" ? id : selected.id;
  if (wordId === meaningId) {
    const matched = [...state.matched, wordId];
    return {
      ...state,
      finishedAt: matched.length === state.words.length ? at : null,
      matched,
      matchedAt: { ...state.matchedAt, [wordId]: at },
      selected: null,
      wrong: null,
    };
  }
  const misses = { ...state.misses };
  misses[wordId] = (misses[wordId] ?? 0) + 1;
  misses[meaningId] = (misses[meaningId] ?? 0) + 1;
  return { ...state, misses, selected: null, wrong: { meaningId, wordId } };
}

/** Per-word results for practice_log: right first time, and how long it took. */
export function matchResults(state: MatchState) {
  let previous = state.startedAt;
  return state.matched.map((wordId) => {
    const at = state.matchedAt[wordId] ?? previous;
    const durationMs = Math.max(0, Math.round(at - previous));
    previous = at;
    return { correct: !state.misses[wordId], durationMs, wordId };
  });
}

/** Pairs matched right first time. */
export function firstTry(state: MatchState): number {
  return state.matched.filter((id) => !state.misses[id]).length;
}

/** "0:42": the soft timer. It counts up and never ends the round. */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export interface BoardsState {
  boards: MatchBoard[];
  /** The board being played. */
  board: number;
  game: MatchState;
  /** Results of the finished boards, for practice_log. */
  results: { wordId: number; correct: boolean; durationMs: number }[];
  startedAt: number;
  finishedAt: number | null;
}

export type BoardsAction = MatchAction | { type: "next-board"; at: number };

const wordsOf = (board: MatchBoard | undefined): MatchWord[] =>
  (board?.pairs ?? []).map((pair) => ({
    gloss: pair.gloss,
    id: pair.wordId,
    lemma: pair.lemma,
  }));

/** A Match round of several boards, played one after another. */
export function newBoards(
  boards: readonly MatchBoard[],
  at: number,
  random: () => number = Math.random
): BoardsState {
  return {
    board: 0,
    boards: [...boards],
    finishedAt: boards.length === 0 ? at : null,
    game: newMatch(wordsOf(boards[0]), at, random),
    results: [],
    startedAt: at,
  };
}

/**
 * Plays the current board. A finished board waits for "next-board" (the UI
 * sends it after a beat), and the round ends with the last board.
 */
export function boardsReducer(
  state: BoardsState,
  action: BoardsAction,
  random: () => number = Math.random
): BoardsState {
  if (state.finishedAt !== null) {
    return state;
  }
  if (action.type === "next-board") {
    if (state.game.finishedAt === null) {
      return state;
    }
    const board = state.board + 1;
    return {
      ...state,
      board,
      game: newMatch(wordsOf(state.boards[board]), action.at, random),
    };
  }
  const game = matchReducer(state.game, action);
  if (game.finishedAt === null || state.game.finishedAt !== null) {
    return { ...state, game };
  }
  const results = [...state.results, ...matchResults(game)];
  const last = state.board >= state.boards.length - 1;
  return { ...state, finishedAt: last ? action.at : null, game, results };
}

/** Pairs across the round. */
export function boardsTotal(state: BoardsState): number {
  return state.boards.reduce((sum, board) => sum + board.pairs.length, 0);
}

/** The pairs that took a wrong try, for the recap. */
export function boardsMisses(state: BoardsState): MatchPair[] {
  const missed = new Set(
    state.results.filter((result) => !result.correct).map((r) => r.wordId)
  );
  return state.boards.flatMap((board) =>
    board.pairs.filter((pair) => missed.has(pair.wordId))
  );
}
