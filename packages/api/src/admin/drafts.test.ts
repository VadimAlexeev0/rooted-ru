import { describe, expect, it } from "vitest";

import { draftRef, tokens } from "./drafts";

describe("tokens", () => {
  it("splits words without punctuation, stress or ё", () => {
    expect(tokens("Я ещё люблю́ черни́ку, а ты?")).toEqual([
      "я",
      "еще",
      "люблю",
      "чернику",
      "а",
      "ты",
    ]);
  });

  it("keeps hyphenated words whole", () => {
    expect(tokens("Где-то там.")).toEqual(["где-то", "там"]);
  });
});

describe("draftRef", () => {
  it("names the draft by its word", () => {
    expect(draftRef(42)).toBe("ai-draft:42");
  });
});
