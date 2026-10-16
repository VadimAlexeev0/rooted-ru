import { alphabetDrill } from "@rooted-ru/content";
import { describe, expect, it } from "vitest";

import { drillDone, drillReducer, drillScore, newDrill } from "./alphabet";

describe("alphabet drill state", () => {
  it("counts the first pick and moves on after Next", () => {
    const questions = alphabetDrill(0, () => 0.3);
    let state = newDrill(questions, 0);
    const [first] = questions;
    state = drillReducer(state, {
      at: 1500,
      option: first?.answer ?? 0,
      type: "pick",
    });
    // A second pick on the same question is ignored.
    state = drillReducer(state, { at: 1600, option: 9, type: "pick" });
    expect(state.results).toEqual([{ correct: true, durationMs: 1500 }]);
    state = drillReducer(state, { at: 2000, type: "next" });
    expect(state.index).toBe(1);
    expect(state.picked).toBeNull();
  });

  it("is done after the last question", () => {
    const questions = alphabetDrill(5, () => 0.6);
    let state = newDrill(questions, 0);
    for (const question of questions) {
      state = drillReducer(state, {
        at: 1,
        option: (question.answer + 1) % question.options.length,
        type: "pick",
      });
      state = drillReducer(state, { at: 2, type: "next" });
    }
    expect(drillDone(state)).toBe(true);
    expect(drillScore(state)).toBe(0);
    expect(state.results).toHaveLength(questions.length);
  });

  it("needs a pick before Next", () => {
    const state = newDrill(alphabetDrill(1), 0);
    expect(drillReducer(state, { at: 5, type: "next" })).toBe(state);
  });
});
