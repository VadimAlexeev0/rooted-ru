import { describe, expect, it } from "vitest";

import { editDistance, isLookalike } from "./lookalike";

describe("editDistance", () => {
  it("counts insertions, deletions and substitutions", () => {
    expect(editDistance("кот", "кот")).toBe(0);
    expect(editDistance("кот", "код")).toBe(1);
    expect(editDistance("кот", "крот")).toBe(1);
    expect(editDistance("книга", "кни")).toBe(2);
  });

  it("stops early past the limit", () => {
    expect(editDistance("а", "абвгд", 2)).toBe(3);
  });
});

describe("isLookalike", () => {
  it("ignores stress marks and ё", () => {
    expect(isLookalike("всё", "все")).toBe(true);
    expect(isLookalike("за́мок", "замо́к")).toBe(true);
  });

  it("allows one letter of difference for short words", () => {
    expect(isLookalike("дом", "дым")).toBe(true);
    expect(isLookalike("дом", "сын")).toBe(false);
  });

  it("allows two letters of difference for longer words", () => {
    expect(isLookalike("прочитать", "прочитано")).toBe(true);
    expect(isLookalike("книга", "кошка")).toBe(false);
  });

  it("treats a shared five-letter start as alike", () => {
    expect(isLookalike("писать", "писатель")).toBe(true);
  });
});
