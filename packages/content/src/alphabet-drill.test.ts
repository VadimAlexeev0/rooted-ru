import { describe, expect, it } from "vitest";

import { ALPHABET } from "./alphabet";
import { alphabetDrill, DRILL_OPTIONS } from "./alphabet-drill";
import { stripStress } from "./stress";

describe("alphabet drill", () => {
  it("asks about every letter, then every word, in each lesson", () => {
    for (const [index, lesson] of ALPHABET.entries()) {
      const drill = alphabetDrill(index);
      const hear = drill.filter((q) => q.kind === "hear");
      const read = drill.filter((q) => q.kind === "read");
      expect(hear.map((q) => q.letter).toSorted()).toEqual(
        lesson.letters.map((l) => l.lower).toSorted()
      );
      expect(read.map((q) => q.word.ru)).toEqual(lesson.words.map((w) => w.ru));
    }
  });

  it("has exactly one option that is in the word", () => {
    for (const [index] of ALPHABET.entries()) {
      for (const question of alphabetDrill(index)) {
        expect(question.options).toHaveLength(DRILL_OPTIONS);
        expect(new Set(question.options).size).toBe(DRILL_OPTIONS);
        if (question.kind !== "hear") {
          continue;
        }
        const spelled = stripStress(question.word.ru).toLowerCase();
        const inWord = question.options.filter((option) =>
          spelled.includes(option.slice(-1))
        );
        expect(inWord, question.word.ru).toEqual([
          question.options[question.answer],
        ]);
      }
    }
  });

  it("points the answer at the right meaning", () => {
    for (const question of alphabetDrill(2)) {
      if (question.kind === "read") {
        expect(question.options[question.answer]).toBe(question.word.en);
      }
    }
  });

  it("is empty for a lesson that doesn't exist", () => {
    expect(alphabetDrill(99)).toEqual([]);
  });
});
