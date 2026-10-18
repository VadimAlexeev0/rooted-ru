import { describe, expect, it } from "vitest";

import { steady } from "./lifecycle/personas";
import { runPersona } from "./lifecycle/run";

// A short learner life on every push: three weeks of the steady persona
// through the real study functions, D1 and the daily checks. The four full
// 90-day lives run with `pnpm test:lifecycle` (test/lifecycle/*.lifecycle.ts).

describe("learner lifecycle", () => {
  it(
    "keeps three weeks of study consistent",
    { timeout: 300_000 },
    async () => {
      const result = await runPersona(
        { ...steady, days: 21 },
        { report: false }
      );
      expect(result.problems).toEqual([]);
      expect(result.run.answers.length).toBeGreaterThan(200);
      expect(result.days.at(-1)?.studiedWords).toBeGreaterThan(40);
    }
  );
});
