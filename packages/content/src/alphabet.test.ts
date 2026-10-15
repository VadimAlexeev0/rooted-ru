import { describe, expect, it } from "vitest";

import { ALPHABET } from "./alphabet";
import { stripStress } from "./stress";

const RUSSIAN = "абвгдеёжзийклмнопрстуфхцчшщъыьэюя";

describe("alphabet primer", () => {
  it("covers all 33 letters exactly once", () => {
    const letters = ALPHABET.flatMap((lesson) =>
      lesson.letters.map((l) => l.lower)
    );
    expect(letters.toSorted().join("")).toBe([...RUSSIAN].toSorted().join(""));
    for (const lesson of ALPHABET) {
      for (const l of lesson.letters) {
        expect(l.upper.toLowerCase()).toBe(l.lower);
      }
    }
  });

  it("spells each lesson's words with letters met so far", () => {
    const known = new Set<string>();
    for (const lesson of ALPHABET) {
      for (const l of lesson.letters) {
        known.add(l.lower);
      }
      for (const word of lesson.words) {
        for (const char of stripStress(word.ru)) {
          expect(known.has(char), `${word.ru} in ${lesson.title}`).toBe(true);
        }
      }
    }
  });

  it("uses each letter in its own example", () => {
    for (const lesson of ALPHABET) {
      for (const l of lesson.letters) {
        expect(stripStress(l.example.ru).toLowerCase()).toContain(l.lower);
      }
    }
  });
});
