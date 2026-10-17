import { describe, expect, it } from "vitest";

import { AI_SETS, STARTER_SLUGS } from "./ai-collections";

describe("starter sets", () => {
  it("are the onboarding sets, and the AI builds each of them", () => {
    expect([...STARTER_SLUGS].toSorted()).toEqual([
      "family",
      "feelings",
      "jobs",
      "music",
      "time",
      "travel",
    ]);
    const built = new Set(AI_SETS.map((spec) => spec.slug));
    for (const slug of STARTER_SLUGS) {
      expect(built.has(slug)).toBe(true);
    }
  });
});
