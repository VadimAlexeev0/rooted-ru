import { describe, expect, it } from "vitest";

import { gradeTyped } from "./typed";

describe("gradeTyped", () => {
  it("ignores stress, ё, case and spaces", () => {
    expect(gradeTyped("Книга ", "кни́га")).toBe("exact");
    expect(gradeTyped("еще", "ещё")).toBe("exact");
  });

  it("calls one wrong letter a slip", () => {
    expect(gradeTyped("кнога", "кни́га")).toBe("slip");
    expect(gradeTyped("книгаа", "кни́га")).toBe("slip");
  });

  it("calls another form of the word a slip", () => {
    expect(gradeTyped("книги", "кни́га", ["кни́ги", "кни́гу"])).toBe("slip");
  });

  it("marks other words and empty answers wrong", () => {
    expect(gradeTyped("стол", "кни́га")).toBe("wrong");
    expect(gradeTyped("   ", "кни́га")).toBe("wrong");
    expect(gradeTyped("да", "до")).toBe("wrong");
  });

  it("accepts Latin transliteration", () => {
    expect(gradeTyped("kniga", "кни́га")).toBe("exact");
    expect(gradeTyped("privet", "приве́т")).toBe("exact");
    expect(gradeTyped("privat", "приве́т")).toBe("slip");
    expect(gradeTyped("stol", "кни́га")).toBe("wrong");
  });
});
