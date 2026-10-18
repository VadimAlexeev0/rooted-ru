import { describe, expect, it } from "vitest";

import { createConfig, defaultConfig } from "./config";
import type { WordState } from "./fsrs";
import { isLate, lateReview, mapAnswer, reviewWord } from "./review";
import type { Answer } from "./review";
import { deriveStage } from "./stage";

const config = defaultConfig;
const now = new Date("2026-03-01T09:00:00Z");
const DAY_MS = 86_400_000;
const days = (n: number) => new Date(now.getTime() + n * DAY_MS);

const reviewState = (overrides: Partial<WordState> = {}): WordState => ({
  difficulty: 5,
  due: now,
  lapses: 0,
  lastReview: days(-10),
  learningStep: 0,
  phase: "review",
  reps: 4,
  scheduledDays: 10,
  stability: 10,
  ...overrides,
});

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === "object" && !(value instanceof Date)) {
    for (const inner of Object.values(value)) {
      deepFreeze(inner);
    }
    Object.freeze(value);
  }
  return value;
};

describe("mapAnswer", () => {
  const cases: [string, Answer, boolean, string | null][] = [
    ["intro, learn it", { choice: "learn", prompt: "intro" }, false, null],
    ["intro, I know this", { choice: "know", prompt: "intro" }, false, null],
    [
      "verified claim",
      { claimedKnown: true, correct: true, prompt: "check" },
      false,
      "easy",
    ],
    [
      "failed claim",
      { claimedKnown: true, correct: false, prompt: "check" },
      false,
      null,
    ],
    ["check correct", { correct: true, prompt: "check" }, false, "good"],
    ["check wrong", { correct: false, prompt: "check" }, false, "again"],
    ["remembered", { prompt: "recall", remembered: true }, true, "good"],
    ["forgot", { prompt: "recall", remembered: false }, true, "again"],
    ["typed exact", { prompt: "type", result: "exact" }, true, "good"],
    ["typed slip", { prompt: "type", result: "slip" }, true, "hard"],
    ["typed wrong", { prompt: "type", result: "wrong" }, true, "again"],
    ["listen correct", { correct: true, prompt: "listen" }, true, "good"],
    ["listen wrong", { correct: false, prompt: "listen" }, true, "again"],
    // A claim on a word that already has state is an ordinary check.
    [
      "claim on a studied word",
      { claimedKnown: true, correct: true, prompt: "check" },
      true,
      "good",
    ],
  ];

  it.each(cases)("%s", (_, answer, hasState, rating) => {
    expect(mapAnswer(answer, hasState, config).rating).toBe(rating);
  });

  it("only rates Hard from typing and Easy from a verified claim", () => {
    for (const [, answer, hasState, rating] of cases) {
      if (rating === "hard") {
        expect(answer.prompt).toBe("type");
      }
      if (rating === "easy") {
        expect(answer).toMatchObject({ claimedKnown: true, correct: true });
        expect(hasState).toBe(false);
      }
    }
  });

  it("queues the right follow-up cards", () => {
    expect(
      mapAnswer({ choice: "learn", prompt: "intro" }, false, config).repeat
    ).toEqual({
      afterCards: config.repeat.afterIntro,
      planned: true,
      prompt: "check",
    });
    expect(
      mapAnswer({ choice: "know", prompt: "intro" }, false, config).repeat
    ).toEqual({
      afterCards: 0,
      claimedKnown: true,
      planned: true,
      prompt: "check",
    });
    expect(
      mapAnswer(
        { claimedKnown: true, correct: false, prompt: "check" },
        false,
        config
      ).repeat
    ).toEqual({ afterCards: 0, planned: false, prompt: "intro" });
    expect(
      mapAnswer({ prompt: "recall", remembered: false }, true, config).repeat
    ).toEqual({
      afterCards: config.repeat.afterMiss,
      planned: false,
      prompt: "check",
    });
    expect(
      mapAnswer({ prompt: "recall", remembered: true }, true, config).repeat
    ).toBeNull();
  });
});

describe("reviewWord", () => {
  it("leaves a word stateless after an intro alone", () => {
    const result = reviewWord(
      null,
      { choice: "learn", prompt: "intro" },
      now,
      config
    );
    expect(result.state).toBeNull();
    expect(result.rating).toBeNull();
    expect(result.elapsedDays).toBeNull();
  });

  it("leaves a word stateless after a failed claim", () => {
    const result = reviewWord(
      null,
      { claimedKnown: true, correct: false, prompt: "check" },
      now,
      config
    );
    expect(result.state).toBeNull();
    expect(result.repeatInSession?.prompt).toBe("intro");
  });

  it("creates learning state on a word's first check", () => {
    const result = reviewWord(
      null,
      { correct: true, prompt: "check" },
      now,
      config
    );
    expect(result.rating).toBe("good");
    expect(result.state?.phase).toBe("learning");
    expect(result.state?.reps).toBe(1);
    expect(result.state?.lastReview).toEqual(now);
    // Short-term steps: comes back within minutes, not days.
    expect(result.state?.due.getTime()).toBeLessThan(now.getTime() + DAY_MS);
    expect(deriveStage(result.state, config)).toBe("learning");
  });

  it("gives a verified prior-knowledge word weeks before it returns", () => {
    const result = reviewWord(
      null,
      { claimedKnown: true, correct: true, prompt: "check" },
      now,
      config
    );
    expect(result.rating).toBe("easy");
    expect(result.state?.phase).toBe("review");
    expect(result.state?.stability).toBeGreaterThanOrEqual(
      config.priorKnowledge.minStabilityDays
    );
    expect(result.state?.due.getTime()).toBeGreaterThanOrEqual(
      days(14).getTime()
    );
    expect(deriveStage(result.state, config)).toBe("solid");
  });

  it("moves a forgotten review word to relearning", () => {
    const before = reviewState();
    const result = reviewWord(
      before,
      { prompt: "recall", remembered: false },
      now,
      config
    );
    expect(result.rating).toBe("again");
    expect(result.state?.phase).toBe("relearning");
    expect(result.state?.lapses).toBe(1);
    expect(result.state?.stability).toBeLessThan(before.stability);
    expect(result.before).toBe(before);
    expect(result.elapsedDays).toBeCloseTo(10);
  });

  it("lengthens the interval after a successful review", () => {
    const result = reviewWord(
      reviewState(),
      { prompt: "recall", remembered: true },
      now,
      config
    );
    expect(result.state?.stability).toBeGreaterThan(10);
    expect(result.state?.scheduledDays).toBeGreaterThan(10);
    expect(result.state?.due.getTime()).toBeGreaterThan(days(10).getTime());
  });

  it("does not push a word out when it is repeated the same day", () => {
    const once = reviewWord(
      reviewState(),
      { prompt: "recall", remembered: true },
      now,
      config
    );
    let { state } = once;
    for (let i = 1; i <= 5; i += 1) {
      ({ state } = reviewWord(
        state,
        { prompt: "recall", remembered: true },
        new Date(now.getTime() + i * 60_000),
        config
      ));
    }
    const drift =
      (state?.due.getTime() ?? 0) - (once.state?.due.getTime() ?? 0);
    // At most a day of rounding plus the minutes that passed.
    expect(drift).toBeLessThanOrEqual(DAY_MS + 5 * 60_000);
  });

  it("schedules shorter intervals at a higher target recall", () => {
    const strict = createConfig({ fsrs: { targetRecall: 0.95 } });
    const loose = createConfig({ fsrs: { targetRecall: 0.8 } });
    const answer: Answer = { prompt: "recall", remembered: true };
    const a = reviewWord(reviewState(), answer, now, strict).state;
    const b = reviewWord(reviewState(), answer, now, loose).state;
    expect(a?.scheduledDays).toBeLessThan(b?.scheduledDays ?? 0);
  });

  it("is pure: same input, same output, input untouched", () => {
    const before = deepFreeze(reviewState());
    const answer = deepFreeze<Answer>({ prompt: "recall", remembered: true });
    const a = reviewWord(before, answer, now, config);
    const b = reviewWord(before, answer, now, config);
    expect(a).toEqual(b);
    expect(before.due).toEqual(now);
  });

  it("stamps the engine version", () => {
    const custom = createConfig({ version: "test-1" });
    expect(
      reviewWord(null, { correct: true, prompt: "check" }, now, custom)
        .engineVersion
    ).toBe("test-1");
  });
});

describe("lateReview", () => {
  it("rates an answer older than the last review but keeps the schedule", () => {
    const state = reviewState({ lastReview: days(-1) });
    expect(isLate(state, days(-2))).toBe(true);
    expect(isLate(state, now)).toBe(false);
    expect(isLate(null, days(-2))).toBe(false);
    const late = lateReview(
      state,
      { prompt: "recall", remembered: false },
      config
    );
    expect(late.rating).toBe("again");
    expect(late.state).toBe(state);
    expect(late.repeatInSession).toBeNull();
  });
});
