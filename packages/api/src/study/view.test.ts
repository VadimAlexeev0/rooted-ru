import { describe, expect, it } from "vitest";

import { cardSenses } from "./view";

describe("cardSenses", () => {
  it("keeps the order given and drops rare meanings and headings", () => {
    expect(
      cardSenses([
        { gloss: "shop", rank: 0 },
        { gloss: "[with genitive]", rank: 1 },
        { gloss: "store", rank: 1 },
        { gloss: "magazine (of a gun)", rank: 2 },
      ])
    ).toEqual(["shop", "store"]);
  });

  it("falls back to rare meanings when there is nothing else", () => {
    expect(cardSenses([{ gloss: "dowry", rank: 2 }])).toEqual(["dowry"]);
  });

  it("shows at most three, without repeats", () => {
    const senses = ["a", "a", "b", "c", "d"].map((gloss) => ({
      gloss,
      rank: 1,
    }));
    expect(cardSenses(senses)).toEqual(["a", "b", "c"]);
  });
});
