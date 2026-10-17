import { describe, expect, it } from "vitest";

import { addKnown, checkStress, russianWords } from "./stress-check";
import type { KnownStress } from "./stress-check";

const known = (...forms: string[]) => {
  const map: KnownStress = new Map();
  for (const form of forms) {
    addKnown(map, form);
  }
  return map;
};

describe("usage note stress check", () => {
  it("lists the words of two or more syllables, without marks", () => {
    expect(russianWords("Takes the genitive: с горы́, из Москвы́.")).toEqual([
      "горы",
      "москвы",
    ]);
  });

  it("corrects a wrong mark when the dictionary knows one stress", () => {
    const result = checkStress("из Мо́сквы", known("Москвы́"));
    expect(result).toMatchObject({ corrected: 1, text: "из Москвы́" });
  });

  it("keeps a mark that matches one of a homograph's stresses", () => {
    const result = checkStress("с горы́", known("го́ры", "горы́"));
    expect(result).toMatchObject({ corrected: 0, removed: 0, text: "с горы́" });
  });

  it("removes a mark that matches none of several stresses", () => {
    const result = checkStress("за замками́", known("за́мками", "замка́ми"));
    expect(result).toMatchObject({ removed: 1, text: "за замками" });
  });

  it("adds a missing mark and leaves unknown words alone", () => {
    const result = checkStress("Он читает книгу, ква́кву.", known("кни́гу"));
    expect(result).toMatchObject({
      added: 1,
      text: "Он читает кни́гу, ква́кву.",
    });
  });

  it("ignores forms that say nothing about stress", () => {
    expect(known("книгу").size).toBe(0);
    expect(known("ёлка").get("ёлка")).toEqual(new Set(["ёлка"]));
  });
});
