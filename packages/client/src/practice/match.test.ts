import { describe, expect, it } from "vitest";

import { clock, firstTry, matchReducer, matchResults, newMatch } from "./match";
import type { MatchAction, MatchState } from "./match";

const WORDS = [
  { gloss: "house", id: 1, lemma: "дом" },
  { gloss: "book", id: 2, lemma: "книга" },
  { gloss: "water", id: 3, lemma: "вода" },
];

function play(state: MatchState, ...actions: MatchAction[]) {
  let next = state;
  for (const action of actions) {
    next = matchReducer(next, action);
  }
  return next;
}
const pick = (side: "word" | "meaning", id: number, at: number) =>
  ({ at, id, side, type: "pick" }) as const;

describe("match", () => {
  it("never deals every meaning beside its own word", () => {
    const state = newMatch(WORDS, 0, () => 0.999);
    expect(state.meaningOrder).not.toEqual(state.wordOrder);
    expect(state.meaningOrder.toSorted()).toEqual([1, 2, 3]);
  });

  it("pairs a word with its meaning from either side", () => {
    const state = play(
      newMatch(WORDS, 0),
      pick("word", 1, 1000),
      pick("meaning", 1, 2000),
      pick("meaning", 2, 3000),
      pick("word", 2, 3500)
    );
    expect(state.matched).toEqual([1, 2]);
    expect(state.selected).toBeNull();
    expect(state.finishedAt).toBeNull();
  });

  it("moves or clears the selection on the same side", () => {
    let state = play(
      newMatch(WORDS, 0),
      pick("word", 1, 1),
      pick("word", 2, 2)
    );
    expect(state.selected).toEqual({ id: 2, side: "word" });
    state = matchReducer(state, pick("word", 2, 3));
    expect(state.selected).toBeNull();
  });

  it("counts a wrong pair against both words", () => {
    const state = play(
      newMatch(WORDS, 0),
      pick("word", 1, 1000),
      pick("meaning", 2, 2000)
    );
    expect(state.wrong).toEqual({ meaningId: 2, wordId: 1 });
    expect(state.misses).toEqual({ 1: 1, 2: 1 });
    expect(state.matched).toEqual([]);
  });

  it("finishes and reports first-try results with durations", () => {
    const state = play(
      newMatch(WORDS, 0),
      pick("word", 1, 1000),
      pick("meaning", 3, 1500),
      pick("word", 3, 2000),
      pick("meaning", 3, 2500),
      pick("word", 1, 4000),
      pick("meaning", 1, 4500),
      pick("word", 2, 6000),
      pick("meaning", 2, 7000)
    );
    expect(state.finishedAt).toBe(7000);
    expect(firstTry(state)).toBe(1);
    expect(matchResults(state)).toEqual([
      { correct: false, durationMs: 2500, wordId: 3 },
      { correct: false, durationMs: 2000, wordId: 1 },
      { correct: true, durationMs: 2500, wordId: 2 },
    ]);
    expect(matchReducer(state, pick("word", 1, 8000))).toBe(state);
  });

  it("formats the soft timer", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(42_900)).toBe("0:42");
    expect(clock(125_000)).toBe("2:05");
  });
});
