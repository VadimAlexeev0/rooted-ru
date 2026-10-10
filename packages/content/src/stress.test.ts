import { describe, expect, it } from "vitest";

import {
  applyStress,
  foldYo,
  splitStress,
  stripStress,
  syllableCount,
} from "./stress";

describe("stress", () => {
  it("strips combining and precomposed stress marks but keeps ё and й", () => {
    expect(stripStress("кни́га")).toBe("книга");
    expect(stripStress("ѐлка")).toBe("елка");
    expect(stripStress("моё й")).toBe("моё й");
    expect(stripStress("самолёт")).toBe("самолёт");
  });

  it("folds ё to е", () => {
    expect(foldYo("Ёлка всё")).toBe("Елка все");
  });

  it("splits a word around its stressed vowel", () => {
    expect(splitStress("кни́га")).toEqual([
      { stressed: false, text: "кн" },
      { stressed: true, text: "и" },
      { stressed: false, text: "га" },
    ]);
    expect(splitStress("ёж")).toEqual([
      { stressed: true, text: "ё" },
      { stressed: false, text: "ж" },
    ]);
    expect(splitStress("в")).toEqual([{ stressed: false, text: "в" }]);
  });

  it("counts syllables", () => {
    expect(syllableCount("кни́га")).toBe(2);
    expect(syllableCount("в")).toBe(0);
  });

  it("copies stress onto matching plain text, keeping its case", () => {
    expect(applyStress("Книгу", "кни́гу")).toBe("Кни́гу");
    expect(applyStress("книгу", "кни́га")).toBe("книгу");
  });
});
