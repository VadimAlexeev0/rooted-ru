import { describe, expect, it } from "vitest";

import { createConfig, defaultConfig } from "./config";
import type { WordState } from "./fsrs";
import { initialLevelEstimate } from "./level";
import {
  buildSession,
  newWordCap,
  repeatBudget,
  shouldRepeat,
} from "./session";
import type { BuildSessionInput, DueWord, NewCandidate } from "./session";

const config = defaultConfig;
const now = new Date("2026-03-01T09:00:00Z");
const DAY_MS = 86_400_000;

const state = (overrides: Partial<WordState> = {}): WordState => ({
  difficulty: 5,
  due: new Date(now.getTime() - DAY_MS),
  lapses: 0,
  lastReview: new Date(now.getTime() - 10 * DAY_MS),
  learningStep: 0,
  phase: "review",
  reps: 3,
  scheduledDays: 9,
  stability: 9,
  ...overrides,
});

const candidates = (count: number, from = 1): NewCandidate[] =>
  Array.from({ length: count }, (_, i) => ({
    frequencyRank: from + i,
    wordId: `n${from + i}`,
  }));

const input = (
  overrides: Partial<BuildSessionInput> = {}
): BuildSessionInput => ({
  candidates: candidates(50),
  config,
  constraints: { length: "standard", recentRecall: null },
  dueStates: [],
  levelEstimate: null,
  now,
  ...overrides,
});

describe("newWordCap", () => {
  it.each([
    [null, 6],
    [0.5, 2],
    [0.79, 2],
    [0.8, 6],
    [0.9, 6],
    [0.92, 6],
    [0.95, 10],
  ])("recent recall %s → %i", (recall, cap) => {
    expect(newWordCap(recall, config)).toBe(cap);
  });
});

describe("repeat budget", () => {
  it("allows 25% extra cards", () => {
    expect(repeatBudget("short", config)).toBe(3);
    expect(repeatBudget("standard", config)).toBe(5);
    expect(repeatBudget("long", config)).toBe(10);
  });

  it("always adds planned follow-ups and budgets the rest", () => {
    const planned = { afterCards: 4, planned: true, prompt: "check" } as const;
    const miss = { afterCards: 3, planned: false, prompt: "check" } as const;
    expect(shouldRepeat(planned, 5, 5)).toBe(true);
    expect(shouldRepeat(miss, 4, 5)).toBe(true);
    expect(shouldRepeat(miss, 5, 5)).toBe(false);
  });
});

describe("buildSession", () => {
  it("is all new words when nothing is due", () => {
    const { cards, composition } = buildSession(input());
    expect(cards.every((c) => c.prompt === "intro" && c.source === "new")).toBe(
      true
    );
    expect(composition).toMatchObject({
      learning: 0,
      newWordCap: 6,
      newWords: 6,
      plannedCards: 12,
      repeatBudget: 5,
      reviews: 0,
    });
    expect(composition.estimatedMinutes).toBe(3);
  });

  it("puts the lowest predicted recall first, learning words included", () => {
    const dueStates: DueWord[] = [
      { state: state({ stability: 30 }), wordId: "strong" },
      { state: state({ phase: "learning", stability: 1 }), wordId: "learning" },
      { state: state({ stability: 2 }), wordId: "weak" },
    ];
    const { cards } = buildSession(input({ candidates: [], dueStates }));
    expect(cards.map((c) => [c.wordId, c.prompt])).toEqual([
      ["learning", "check"],
      ["weak", "recall"],
      ["strong", "recall"],
    ]);
  });

  it("puts a word left waiting for days first, however stable", () => {
    const dueStates: DueWord[] = [
      { state: state({ stability: 2 }), wordId: "weak" },
      {
        state: state({
          due: new Date(now.getTime() - 5 * DAY_MS),
          stability: 90,
        }),
        wordId: "waiting",
      },
      {
        state: state({
          due: new Date(now.getTime() - 4 * DAY_MS),
          stability: 60,
        }),
        wordId: "waiting-less",
      },
    ];
    const { cards } = buildSession(input({ candidates: [], dueStates }));
    expect(cards.map((c) => c.wordId)).toEqual([
      "waiting",
      "waiting-less",
      "weak",
    ]);
  });

  it("fills a short round with the learning word over a safer review", () => {
    const dueStates: DueWord[] = [
      ...Array.from({ length: 10 }, (_, i) => ({
        state: state({ stability: 20 + i }),
        wordId: `review-${i}`,
      })),
      {
        state: state({ phase: "relearning", stability: 0.5 }),
        wordId: "lapsed",
      },
    ];
    const { cards } = buildSession(
      input({
        candidates: [],
        constraints: { length: "short", recentRecall: null },
        dueStates,
      })
    );
    expect(cards.map((c) => c.wordId)).toContain("lapsed");
  });

  it("rotates review cards through the card types the learner turned on", () => {
    const dueStates: DueWord[] = [
      { state: state({ stability: 3 }), wordId: "growing-a" },
      { state: state({ stability: 3.1 }), wordId: "growing-b" },
      { state: state({ stability: 30 }), wordId: "solid-a" },
      { state: state({ stability: 31 }), wordId: "solid-b" },
      { state: state({ stability: 32 }), wordId: "solid-c" },
      { state: state({ phase: "learning", stability: 1 }), wordId: "learning" },
    ];
    const prompts = (variants?: { type: boolean; listen: boolean }) =>
      Object.fromEntries(
        buildSession(
          input({
            candidates: [],
            constraints: { length: "standard", recentRecall: null, variants },
            dueStates,
          })
        ).cards.map((c) => [c.wordId, c.prompt])
      );
    expect(Object.values(prompts())).not.toContain("type");
    const both = prompts({ listen: true, type: true });
    expect(both.learning).toBe("check");
    expect([both["growing-a"], both["growing-b"]].toSorted()).toEqual([
      "recall",
      "type",
    ]);
    expect(
      [both["solid-a"], both["solid-b"], both["solid-c"]].toSorted()
    ).toEqual(["listen", "recall", "type"]);
    // Listen only reaches words at Solid and above.
    const listenOnly = prompts({ listen: true, type: false });
    expect(listenOnly["growing-a"]).toBe("recall");
    expect(listenOnly["growing-b"]).toBe("recall");
    expect(Object.values(listenOnly)).toContain("listen");
  });

  it("leaves out words that are not due yet, but learns ahead in steps", () => {
    const dueStates: DueWord[] = [
      {
        state: state({ due: new Date(now.getTime() + DAY_MS) }),
        wordId: "later",
      },
      {
        state: state({
          due: new Date(now.getTime() + 5 * 60_000),
          phase: "learning",
        }),
        wordId: "soon",
      },
      {
        state: state({ due: new Date(now.getTime() + 5 * 60_000) }),
        wordId: "review-soon",
      },
    ];
    const { cards } = buildSession(input({ candidates: [], dueStates }));
    expect(cards.map((c) => c.wordId)).toEqual(["soon"]);
  });

  it("never introduces a studied word as new", () => {
    const dueStates: DueWord[] = [
      { state: state({ due: new Date(now.getTime() + DAY_MS) }), wordId: "n1" },
    ];
    const { cards } = buildSession(input({ dueStates }));
    expect(cards.map((c) => c.wordId)).not.toContain("n1");
  });

  it("reserves a follow-up slot for each new word within the length", () => {
    const dueStates: DueWord[] = Array.from({ length: 15 }, (_, i) => ({
      state: state(),
      wordId: `d${i}`,
    }));
    const { composition } = buildSession(input({ dueStates }));
    expect(composition.reviews).toBe(15);
    expect(composition.newWords).toBe(2);
    expect(composition.plannedCards).toBe(19);
  });

  it("fills the session with reviews when that many are due", () => {
    const dueStates: DueWord[] = Array.from({ length: 30 }, (_, i) => ({
      state: state(),
      wordId: `d${i}`,
    }));
    const { cards, composition } = buildSession(input({ dueStates }));
    expect(cards).toHaveLength(20);
    expect(composition.newWords).toBe(0);
  });

  it("paces new words by recent recall", () => {
    const low = buildSession(
      input({ constraints: { length: "long", recentRecall: 0.7 } })
    );
    const high = buildSession(
      input({ constraints: { length: "long", recentRecall: 0.97 } })
    );
    expect(low.composition.newWords).toBe(2);
    expect(high.composition.newWords).toBe(10);
  });

  it("picks new words just beyond the learner's level", () => {
    const { cards } = buildSession(
      input({
        candidates: candidates(3000),
        levelEstimate: initialLevelEstimate("basics", config),
      })
    );
    const ranks = cards.map((c) => Number(c.wordId.slice(1)));
    for (const rank of ranks) {
      expect(rank).toBeGreaterThanOrEqual(395);
      expect(rank).toBeLessThan(420);
    }
  });

  it("puts queued words first, in order", () => {
    const queued: NewCandidate[] = [
      { frequencyRank: 2900, queued: true, wordId: "q1" },
      { frequencyRank: 10, queued: true, wordId: "q2" },
    ];
    const { cards } = buildSession(
      input({ candidates: [...candidates(20), ...queued] })
    );
    expect(cards.slice(0, 2).map((c) => c.wordId)).toEqual(["q1", "q2"]);
  });

  it("spreads new words among reviews", () => {
    const dueStates: DueWord[] = Array.from({ length: 8 }, (_, i) => ({
      state: state(),
      wordId: `d${i}`,
    }));
    const { cards } = buildSession(input({ dueStates }));
    const intros = cards.flatMap((c, i) => (c.prompt === "intro" ? [i] : []));
    expect(intros).toHaveLength(6);
    expect(intros[0]).toBeGreaterThan(0);
    expect(intros.at(-1)).toBeLessThan(cards.length - 1);
  });

  it("never introduces two confusable words in one session", () => {
    const pool: NewCandidate[] = [
      { confusableKeys: ["root:ход"], frequencyRank: 1, wordId: "ходить" },
      { confusableKeys: ["root:ход"], frequencyRank: 2, wordId: "выход" },
      { frequencyRank: 3, wordId: "дом" },
    ];
    const { cards } = buildSession(input({ candidates: pool }));
    const ids = cards.map((c) => c.wordId);
    expect(ids).toHaveLength(2);
    expect(ids).toContain("дом");
    expect(ids.filter((id) => id !== "дом")).toHaveLength(1);
  });

  it("keeps confusable cards apart", () => {
    const dueStates: DueWord[] = [
      { confusableKeys: ["a"], state: state({ stability: 1 }), wordId: "a1" },
      { confusableKeys: ["a"], state: state({ stability: 2 }), wordId: "a2" },
      { state: state({ stability: 3 }), wordId: "b" },
      { state: state({ stability: 4 }), wordId: "c" },
      { state: state({ stability: 5 }), wordId: "d" },
    ];
    const { cards } = buildSession(input({ candidates: [], dueStates }));
    const order = cards.map((c) => c.wordId);
    expect(order.indexOf("a2") - order.indexOf("a1")).toBeGreaterThan(
      config.session.confusableGap
    );
  });

  it("drops duplicate words", () => {
    const dueStates: DueWord[] = [
      { state: state(), wordId: "x" },
      { state: state(), wordId: "x" },
    ];
    const { cards } = buildSession(
      input({ candidates: [...candidates(3), ...candidates(3)], dueStates })
    );
    const ids = cards.map((c) => c.wordId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("respects the session length setting", () => {
    const dueStates: DueWord[] = Array.from({ length: 60 }, (_, i) => ({
      state: state(),
      wordId: `d${i}`,
    }));
    expect(
      buildSession(
        input({
          constraints: { length: "short", recentRecall: null },
          dueStates,
        })
      ).cards
    ).toHaveLength(10);
    expect(
      buildSession(
        input({
          constraints: { length: "long", recentRecall: null },
          dueStates,
        })
      ).cards
    ).toHaveLength(40);
  });

  it("is deterministic", () => {
    const dueStates: DueWord[] = Array.from({ length: 9 }, (_, i) => ({
      state: state({ stability: 1 + (i % 3) }),
      wordId: `d${i}`,
    }));
    expect(buildSession(input({ dueStates }))).toEqual(
      buildSession(input({ dueStates }))
    );
  });

  it("uses custom config lengths", () => {
    const custom = createConfig({ session: { lengths: { short: 4 } } });
    const { composition } = buildSession(
      input({
        config: custom,
        constraints: { length: "short", recentRecall: null },
      })
    );
    expect(composition.newWords).toBe(2);
  });
});
