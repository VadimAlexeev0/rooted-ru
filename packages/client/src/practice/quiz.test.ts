import { describe, expect, it } from "vitest";

import { boardsMisses, boardsReducer, newBoards } from "./match";
import type { BoardsAction, BoardsState } from "./match";
import type { QuizQuestion } from "./modes";
import {
  answerText,
  newQuiz,
  quizMisses,
  quizReducer,
  quizScore,
} from "./quiz";

const choice: QuizQuestion = {
  answers: [1],
  en: "help",
  explain: "помога́ть takes the dative.",
  hint: null,
  kind: "choice",
  options: ["бра́та", "бра́ту", "бра́том"],
  ru: "помога́ть ___",
  slug: "pomogat",
  wordId: 1,
};

const stress: QuizQuestion = {
  answers: [1],
  en: "hand · accusative singular",
  kind: "stress",
  slug: "ruka",
  text: "руку",
  vowels: [1, 3],
  wordId: 2,
};

describe("quiz", () => {
  it("scores each pick and moves on with Continue", () => {
    let state = newQuiz([choice, stress], 0);
    state = quizReducer(state, { at: 1500, index: 0, type: "pick" });
    // A second pick on the same question is ignored.
    state = quizReducer(state, { at: 1600, index: 1, type: "pick" });
    expect(state.results).toEqual([
      { correct: false, durationMs: 1500, wordId: 1 },
    ]);
    state = quizReducer(state, { at: 2000, type: "next" });
    // Consonants can't be picked on a stress question.
    state = quizReducer(state, { at: 2100, index: 0, type: "pick" });
    expect(state.picked).toBeNull();
    state = quizReducer(state, { at: 2500, index: 1, type: "pick" });
    state = quizReducer(state, { at: 3000, type: "next" });
    expect(state.finishedAt).toBe(3000);
    expect(quizScore(state)).toBe(1);
    expect(quizMisses(state)).toEqual([choice]);
  });

  it("needs a pick before Continue", () => {
    const state = quizReducer(newQuiz([choice], 0), { at: 10, type: "next" });
    expect(state.index).toBe(0);
  });

  it("writes the answer out", () => {
    expect(answerText(choice)).toBe("бра́ту");
    expect(answerText(stress)).toBe("ру́ку");
  });
});

const board = (start: number) => ({
  heading: null,
  pairs: [0, 1, 2].map((offset) => ({
    gloss: `meaning ${start + offset}`,
    lemma: `слово${start + offset}`,
    slug: `s${start + offset}`,
    wordId: start + offset,
  })),
});

function play(state: BoardsState, ...actions: BoardsAction[]) {
  let next = state;
  for (const action of actions) {
    next = boardsReducer(next, action, () => 0.5);
  }
  return next;
}
const pair = (id: number, at: number): BoardsAction[] => [
  { at, id, side: "word", type: "pick" },
  { at: at + 1, id, side: "meaning", type: "pick" },
];

describe("Match boards", () => {
  it("plays boards in turn and ends with the last", () => {
    let state = newBoards([board(1), board(10)], 0, () => 0.5);
    state = play(
      state,
      { at: 5, id: 1, side: "word", type: "pick" },
      { at: 6, id: 2, side: "meaning", type: "pick" },
      ...pair(1, 10),
      ...pair(2, 20),
      ...pair(3, 30)
    );
    expect(state.game.finishedAt).not.toBeNull();
    expect(state.finishedAt).toBeNull();
    state = play(state, { at: 40, type: "next-board" });
    expect(state.board).toBe(1);
    state = play(state, ...pair(10, 50), ...pair(11, 60), ...pair(12, 70));
    expect(state.finishedAt).toBe(71);
    expect(state.results).toHaveLength(6);
    expect(boardsMisses(state).map((p) => p.wordId)).toEqual([1, 2]);
  });
});
