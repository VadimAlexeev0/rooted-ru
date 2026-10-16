import { describe, expect, it } from "vitest";

import { isGrammarHeading, shortGloss } from "./gloss";

const cases: [string, string][] = [
  ["that, those (distal to an observer)", "that, those"],
  [
    "Siberia (the region of Russia in Asia, stretching from the Pacific Ocean to Ural Mountains)",
    "Siberia",
  ],
  [
    "a surname, Lenin (the famous alias of Russian revolutionary leader)",
    "Lenin (surname)",
  ],
  [
    "a male given name, Dmitry or its forms, equivalent to English Demetrius",
    "Dmitry (male name)",
  ],
  [
    'Generic demonstrative pronoun. Translated as "this" or "that" (or their plural forms, "these" or "those"), depending on the context.',
    "this, that, these, those",
  ],
  [
    "to be necessary, to be required [with dative ‘for someone’ and infinitive ‘to do something’] (idiomatically translated by English have to)",
    "to be necessary, to be required",
  ],
  [
    "such (a), such, that/this kind/sort/type of, those/these kinds/sorts/types of, like that/this/those/these; in the negative also: no such",
    "such, that/this kind/sort/type of",
  ],
  ["house", "house"],
  ["to study, to learn (implying an in-depth approach)", "to study, to learn"],
];

describe("shortGloss", () => {
  for (const [gloss, short] of cases) {
    it(`shortens ${gloss.slice(0, 30)}…`, () => {
      expect(shortGloss(gloss)).toBe(short);
    });
  }

  it("never returns an empty gloss", () => {
    expect(shortGloss("(only an aside)")).toBe("(only an aside)");
  });

  it("keeps short glosses within the limit", () => {
    expect(
      shortGloss(
        "scheme, schema, arrangement, layout, outline, framework (combination of components)"
      )
    ).toBe("scheme, schema, arrangement, layout");
  });
});

describe("isGrammarHeading", () => {
  it("spots Wiktionary case headings, not meanings", () => {
    expect(isGrammarHeading("[with prepositional]")).toBe(true);
    expect(isGrammarHeading(" [with accusative] ")).toBe(true);
    expect(isGrammarHeading("in, at, on")).toBe(false);
    expect(isGrammarHeading("[colloquial] mate")).toBe(false);
  });
});
