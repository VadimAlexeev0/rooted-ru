import { describe, expect, it } from "vitest";

import { MOTIVATION, MOTIVATIONS, projectedWords } from "./motivation";

describe("motivation", () => {
  it("covers every motivation", () => {
    expect(Object.keys(MOTIVATION).toSorted()).toEqual(
      [...MOTIVATIONS].toSorted()
    );
  });

  it("projects words from rounds a day", () => {
    expect(projectedWords(1, 30)).toBe(150);
    expect(projectedWords(2, 30)).toBe(300);
    expect(projectedWords(1, 7)).toBe(30);
  });
});
