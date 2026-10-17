import { describe, expect, it } from "vitest";

import {
  applyStress,
  foldYo,
  splitStress,
  stressLabel,
  stripStress,
  syllableCount,
  unstressMonosyllables,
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

  it("describes where the stress falls for screen readers", () => {
    expect(stressLabel("ходи́ть")).toBe("ходить, stress on the second syllable");
    expect(stressLabel("вы́ход")).toBe("выход, stress on the first syllable");
    expect(stressLabel("дом")).toBeUndefined();
    expect(stressLabel("до́брый день")).toBeUndefined();
  });
});

describe("unstressMonosyllables", () => {
  it("drops marks from one-syllable words", () => {
    expect(unstressMonosyllables("Зде́сь мой бра́т, со мно́й.")).toBe(
      "Здесь мой брат, со мной."
    );
  });

  it("keeps marks on longer words", () => {
    expect(unstressMonosyllables("три дня́ подря́д")).toBe("три дня подря́д");
  });

  it("keeps a preposition that takes the stress of the next word", () => {
    expect(unstressMonosyllables("бок о́ бок, на́ пол")).toBe(
      "бок о́ бок, на́ пол"
    );
    expect(unstressMonosyllables("на́ сто́л")).toBe("на стол");
  });

  it("leaves English alone", () => {
    expect(unstressMonosyllables("in a row (подря́д)")).toBe(
      "in a row (подря́д)"
    );
  });
});
