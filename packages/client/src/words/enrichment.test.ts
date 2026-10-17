import { describe, expect, it } from "vitest";

import {
  isStrongRegister,
  levelsIn,
  registerLabel,
  splitMeanings,
} from "./enrichment";

const sense = (gloss: string, rank: "core" | "useful" | "rare" | null) => ({
  gloss,
  rank,
});

describe("registerLabel", () => {
  it("labels marked registers and leaves neutral words bare", () => {
    expect(registerLabel("informal")).toBe("informal");
    expect(registerLabel("mat")).toBe("obscene");
    expect(registerLabel("neutral")).toBeNull();
    expect(registerLabel(null)).toBeNull();
  });

  it("tints only words a learner may not want to say", () => {
    expect(isStrongRegister("vulgar")).toBe(true);
    expect(isStrongRegister("formal")).toBe(false);
  });
});

describe("splitMeanings", () => {
  it("folds rare meanings away once ranked", () => {
    const { rare, shown } = splitMeanings([
      sense("shop", "core"),
      sense("[with accusative]", null),
      sense("magazine (of a gun)", "rare"),
    ]);
    expect(shown.map((s) => s.gloss)).toEqual(["shop"]);
    expect(rare.map((s) => s.gloss)).toEqual(["magazine (of a gun)"]);
  });

  it("keeps everything, headings too, before the AI has ranked", () => {
    const senses = [sense("[with dative]", null), sense("to give", null)];
    expect(splitMeanings(senses)).toEqual({ rare: [], shown: senses });
  });

  it("never folds every meaning away", () => {
    const senses = [sense("a", "rare"), sense("b", "rare")];
    expect(splitMeanings(senses).shown).toHaveLength(2);
  });
});

describe("levelsIn", () => {
  it("lists the levels present, easiest first", () => {
    expect(
      levelsIn([{ cefr: "B1" }, { cefr: null }, { cefr: "A1" }, { cefr: "B1" }])
    ).toEqual(["A1", "B1"]);
  });
});
