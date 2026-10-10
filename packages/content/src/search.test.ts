import { describe, expect, it } from "vitest";

import {
  englishKey,
  glossTerms,
  latinKey,
  russianKey,
  russianLatinKeys,
  searchKeys,
} from "./search";
import { transliterate } from "./translit";

describe("russianKey", () => {
  it("ignores stress, case, ё/е and punctuation", () => {
    expect(russianKey("Кни́га")).toBe("книга");
    expect(russianKey("всё")).toBe(russianKey("все"));
    expect(russianKey("кто-нибудь")).toBe(russianKey("кто нибудь"));
  });
});

describe("latinKey", () => {
  it("matches common ways of typing Russian in Latin letters", () => {
    const [stored] = russianLatinKeys("здра́вствуйте");
    for (const typed of ["zdravstvuyte", "zdravstvujte", "Zdravstvuite"]) {
      expect(latinKey(typed)).toBe(stored);
    }
    const [shchi] = russianLatinKeys("щи");
    expect(latinKey("schi")).toBe(shchi);
    expect(latinKey("shchi")).toBe(shchi);
    const [russia] = russianLatinKeys("Росси́я");
    expect(latinKey("rossia")).toBe(russia);
    expect(latinKey("rossija")).toBe(russia);
    const [novyy] = russianLatinKeys("но́вый");
    expect(latinKey("novyj")).toBe(novyy);
    expect(latinKey("novy")).toBe(novyy);
    const [khorosho] = russianLatinKeys("хорошо́");
    expect(latinKey("horosho")).toBe(khorosho);
  });

  it("indexes ё both as yo and as e", () => {
    const keys = russianLatinKeys("ещё");
    expect(keys).toContain(latinKey("eshchyo"));
    expect(keys).toContain(latinKey("yeshche"));
  });
});

describe("transliterate", () => {
  it("romanises for display", () => {
    expect(transliterate("Щи и борщ")).toBe("Shchi i borshch");
    expect(transliterate("но́вый")).toBe("novyy");
    expect(transliterate("объе́кт")).toBe("obekt");
  });
});

describe("searchKeys", () => {
  it("routes Cyrillic queries to Russian matching", () => {
    expect(searchKeys(" Кни́гу ")).toEqual({
      kind: "russian",
      russian: "книгу",
    });
  });

  it("routes Latin queries to both romanised Russian and English", () => {
    expect(searchKeys("Hello!")).toEqual({
      english: "hello",
      kind: "latin",
      latin: "helo",
    });
  });

  it("treats punctuation-only queries as empty", () => {
    expect(searchKeys("  ?! ")).toEqual({ kind: "empty" });
  });
});

describe("glossTerms", () => {
  it("splits glosses into searchable phrases", () => {
    expect(
      glossTerms("to lecture, to give a lecture (formal); a book")
    ).toEqual(["lecture", "give a lecture", "book"]);
    expect(englishKey("Way-out!")).toBe("way out");
  });
});
