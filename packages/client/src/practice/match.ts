// The Match game shared by web and native (product spec §7.10): Russian words
// on one side, meanings on the other, tap one of each to pair them. A pure
// reducer, like the study session, so both clients behave the same.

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

/** A finished round's analytics properties (packages/analytics). */
export function practiceProps(state: MatchState) {
  return {
    duration_ms: (state.finishedAt ?? state.startedAt) - state.startedAt,
    first_try: firstTry(state),
    mode: "match" as const,
    pairs: state.words.length,
  };
}
