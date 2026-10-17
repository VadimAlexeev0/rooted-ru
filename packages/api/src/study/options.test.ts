import { describe, expect, it } from "vitest";

import { glossMeanings, pickOptions, seededRandom } from "./options";
import type { OptionWord } from "./options";

const target: OptionWord = {
  bare: "книга",
  frequencyRank: 300,
  gloss: "book",
  id: 1,
};

const pool: OptionWord[] = [
  { bare: "стол", frequencyRank: 310, gloss: "table", id: 2 },
  { bare: "окно", frequencyRank: 290, gloss: "window", id: 3 },
  { bare: "письмо", frequencyRank: 305, gloss: "letter", id: 4 },
  { bare: "дверь", frequencyRank: 320, gloss: "door", id: 5 },
  { bare: "том", frequencyRank: 330, gloss: "book", id: 6 },
  { bare: "город", frequencyRank: 280, gloss: "city", id: 7 },
  { bare: "кника", frequencyRank: 301, gloss: "lookalike", id: 8 },
  { bare: "море", frequencyRank: 4000, gloss: "sea", id: 9 },
];

describe("pickOptions", () => {
  it("includes the target and three distractors", () => {
    const options = pickOptions(target, pool, "s1:3");
    expect(options).toHaveLength(4);
    expect(options).toContain(1);
    expect(new Set(options).size).toBe(4);
  });

  it("skips lookalikes and words with the same meaning", () => {
    for (let n = 0; n < 50; n += 1) {
      const options = pickOptions(target, pool, `seed-${n}`);
      expect(options).not.toContain(8);
      expect(options).not.toContain(6);
    }
  });

  it("skips options that share one meaning", () => {
    const za: OptionWord = {
      bare: "за",
      frequencyRank: 20,
      gloss: "for, after",
      id: 20,
    };
    const prepositions: OptionWord[] = [
      { bare: "для", frequencyRank: 21, gloss: "for", id: 21 },
      { bare: "после", frequencyRank: 22, gloss: "after (time)", id: 22 },
      { bare: "в", frequencyRank: 23, gloss: "in, into", id: 23 },
      { bare: "на", frequencyRank: 24, gloss: "on, onto", id: 24 },
      { bare: "у", frequencyRank: 25, gloss: "near, at", id: 25 },
      { bare: "к", frequencyRank: 26, gloss: "towards, to", id: 26 },
      { bare: "о", frequencyRank: 27, gloss: "about", id: 27 },
    ];
    for (let n = 0; n < 50; n += 1) {
      const options = pickOptions(za, prepositions, `seed-${n}`);
      expect(options).not.toContain(21);
      expect(options).not.toContain(22);
    }
  });

  it("splits a gloss into its meanings", () => {
    expect(glossMeanings("for, after")).toEqual(["for", "after"]);
    expect(glossMeanings("to read (a book); to study")).toEqual([
      "read",
      "study",
    ]);
    expect(glossMeanings("oh!")).toEqual(glossMeanings("ah, oh").slice(1));
    expect(glossMeanings(null)).toEqual([]);
  });

  it("is deterministic for a seed", () => {
    expect(pickOptions(target, pool, "a")).toEqual(
      pickOptions(target, pool, "a")
    );
  });

  it("returns what it can from a small pool", () => {
    expect(pickOptions(target, pool.slice(0, 1), "x").toSorted()).toEqual([
      1, 2,
    ]);
    expect(pickOptions(target, [], "x")).toEqual([1]);
  });

  it("puts the target in every position", () => {
    const positions = new Set<number>();
    for (let n = 0; n < 100; n += 1) {
      positions.add(pickOptions(target, pool, `p${n}`).indexOf(1));
    }
    expect(positions).toEqual(new Set([0, 1, 2, 3]));
  });
});

describe("seededRandom", () => {
  it("stays in [0, 1)", () => {
    const random = seededRandom("abc");
    for (let n = 0; n < 1000; n += 1) {
      const value = random();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
