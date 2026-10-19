import { describe, expect, it } from "vitest";

import type { AnswerResult, SessionView, StudyCard } from "../api";
import {
  currentCard,
  initialStudyState,
  landings,
  progress,
  studyReducer,
  summary,
} from "./state";
import type { StudyAction } from "./state";

const card = (
  seq: number,
  prompt: StudyCard["prompt"],
  wordId = seq
): StudyCard => ({
  answered: false,
  correctOption: null,
  forms: null,
  options: prompt === "check" ? [{ gloss: "a" }, { gloss: "b" }] : null,
  prompt,
  seq,
  sortKey: seq,
  source: prompt === "recall" ? "due" : "new",
  wordId,
});

const word = (id: number) => ({
  animate: null,
  aspect: null,
  audio: null,
  emoji: null,
  example: null,
  gender: null,
  id,
  knownRelative: null,
  leech: false,
  lemma: `сло́во${id}`,
  pos: "noun",
  senses: [`meaning ${id}`],
  slug: `slovo-${id}`,
  translit: `slovo${id}`,
});

const session = (cards: StudyCard[]): SessionView => ({
  cards,
  expiresAt: new Date("2026-10-16T00:00:00Z"),
  id: "s1",
  localDate: "2026-10-15",
  plannedCards: cards.length,
  status: "active",
  words: [...new Set(cards.map((c) => c.wordId))].map(word),
});

const result = (overrides: Partial<AnswerResult> = {}): AnswerResult => ({
  addedCard: null,
  attempt: 0,
  completed: false,
  correct: null,
  correctOption: null,
  due: null,
  previousStage: "new",
  rating: null,
  replayed: false,
  seq: 1,
  stage: "new",
  typed: null,
  ...overrides,
});

const run = (actions: StudyAction[], start = initialStudyState("s1")) => {
  let state = start;
  for (const action of actions) {
    state = studyReducer(state, action);
  }
  return state;
};

describe("study state", () => {
  it("starts on the first unanswered card", () => {
    const state = run([
      {
        session: session([card(1, "intro"), card(2, "recall")]),
        type: "loaded",
      },
    ]);
    expect(state.status).toBe("studying");
    expect(currentCard(state)?.seq).toBe(1);
    expect(progress(state)).toEqual({ done: 0, total: 2 });
  });

  it("slots an added repeat in by sort key", () => {
    const loaded = run([
      {
        session: session([
          card(1, "intro"),
          card(2, "recall"),
          card(3, "recall"),
        ]),
        type: "loaded",
      },
      { answer: { choice: "learn", prompt: "intro" }, type: "submit" },
    ]);
    // The next card shows while the answer saves.
    expect(loaded.pending).toBeNull();
    expect(loaded.saving).toMatchObject([{ attempt: 0, seq: 1 }]);
    expect(currentCard(loaded)?.seq).toBe(2);
    const repeat = { ...card(4, "check", 1), sortKey: 2.5 };
    const saved = studyReducer(loaded, {
      answer: { choice: "learn", prompt: "intro" },
      at: 0,
      result: result({ addedCard: repeat }),
      seq: 1,
      type: "saved",
    });
    expect(saved.cards.map((c) => c.seq)).toEqual([1, 2, 4, 3]);
    expect(currentCard(saved)?.seq).toBe(2);
    expect(saved.saving).toEqual([]);
    expect(saved.undo).toEqual({ at: 0, seq: 1 });
  });

  it("grades a check on the device, and moves on once it's saved", () => {
    const checked = run([
      {
        session: session([
          { ...card(1, "check"), correctOption: 0 },
          card(2, "recall"),
        ]),
        type: "loaded",
      },
      { answer: { choice: 1, prompt: "check" }, type: "submit" },
    ]);
    expect(checked.pending).toBeNull();
    expect(checked.feedback).toMatchObject({
      choice: 1,
      result: { correct: false, correctOption: 0 },
      seq: 1,
    });
    // Its answer could bring the next card, so moving on waits for it.
    const waiting = studyReducer(checked, { type: "advance" });
    expect(waiting.feedback?.waiting).toBe(true);
    expect(currentCard(waiting)?.seq).toBe(1);
    const saved = studyReducer(waiting, {
      answer: { choice: 1, prompt: "check" },
      at: 0,
      result: result({ correct: false, correctOption: 0, rating: "again" }),
      seq: 1,
      type: "saved",
    });
    expect(saved.feedback).toBeNull();
    expect(currentCard(saved)?.seq).toBe(2);
  });

  it("grades a typed answer on the device", () => {
    const state = run([
      {
        session: session([
          { ...card(1, "type"), forms: [] },
          card(2, "recall"),
        ]),
        type: "loaded",
      },
      { answer: { prompt: "type", typed: "слово1" }, type: "submit" },
    ]);
    expect(state.feedback).toMatchObject({
      result: { typed: "exact" },
      typed: "слово1",
    });
  });

  it("waits for the server where it decides what comes next", () => {
    const know = run([
      {
        session: session([card(1, "intro"), card(2, "recall")]),
        type: "loaded",
      },
      { answer: { choice: "know", prompt: "intro" }, type: "submit" },
    ]);
    // "I know this" is checked straight away.
    expect(know.pending).toMatchObject({ seq: 1 });
    expect(currentCard(know)?.seq).toBe(1);
    const last = run([
      { session: session([card(1, "recall")]), type: "loaded" },
      { answer: { prompt: "recall", remembered: false }, type: "submit" },
    ]);
    // The last card can bring a repeat or the end.
    expect(last.pending).toMatchObject({ seq: 1 });
    // A check card without its answer waits too.
    const blind = run([
      {
        session: session([card(1, "check"), card(2, "recall")]),
        type: "loaded",
      },
      { answer: { choice: 0, prompt: "check" }, type: "submit" },
    ]);
    expect(blind.feedback).toBeNull();
    expect(blind.pending).toMatchObject({ seq: 1 });
  });

  it("lets one answer at a time go ahead of the server", () => {
    const loaded = run([
      {
        session: session([
          card(1, "recall"),
          card(2, "recall"),
          card(3, "recall"),
        ]),
        type: "loaded",
      },
    ]);
    const recall = { prompt: "recall", remembered: true } as const;
    const ahead = run(
      [
        { answer: recall, type: "submit" },
        { answer: recall, type: "submit" },
      ],
      loaded
    );
    expect(ahead.saving.map((p) => p.seq)).toEqual([1, 2]);
    expect(ahead.pending).toMatchObject({ seq: 2 });
    expect(currentCard(ahead)?.seq).toBe(2);
    const first = studyReducer(ahead, {
      answer: recall,
      at: 0,
      result: result({ rating: "good", seq: 1 }),
      seq: 1,
      type: "saved",
    });
    // Undo is for the latest answer, once that one's saved.
    expect(first.undo).toBeNull();
    expect(currentCard(first)?.seq).toBe(2);
    const second = studyReducer(first, {
      answer: recall,
      at: 1,
      result: result({ rating: "good", seq: 2 }),
      seq: 2,
      type: "saved",
    });
    expect(currentCard(second)?.seq).toBe(3);
    expect(second.undo).toEqual({ at: 1, seq: 2 });
  });

  it("keeps a revealed card revealed when an earlier answer lands", () => {
    const state = run([
      {
        session: session([
          card(1, "recall"),
          card(2, "recall"),
          card(3, "recall"),
        ]),
        type: "loaded",
      },
      { answer: { prompt: "recall", remembered: true }, type: "submit" },
      { type: "reveal" },
      {
        answer: { prompt: "recall", remembered: true },
        at: 0,
        result: result({ rating: "good" }),
        seq: 1,
        type: "saved",
      },
    ]);
    expect(currentCard(state)?.seq).toBe(2);
    expect(state.revealed).toBe(true);
  });

  it("drops answers still saving when the round reloads", () => {
    const cards = [card(1, "recall"), card(2, "recall")];
    const state = run([
      { session: session(cards), type: "loaded" },
      { answer: { prompt: "recall", remembered: true }, type: "submit" },
      { session: session(cards), type: "loaded" },
    ]);
    expect(state.saving).toEqual([]);
    expect(currentCard(state)?.seq).toBe(1);
  });

  it("holds check feedback until the learner moves on", () => {
    const state = run([
      {
        session: session([card(1, "check"), card(2, "recall")]),
        type: "loaded",
      },
      { answer: { choice: 1, prompt: "check" }, type: "submit" },
      {
        answer: { choice: 1, prompt: "check" },
        at: 0,
        result: result({ correct: false, correctOption: 0, rating: "again" }),
        seq: 1,
        type: "saved",
      },
    ]);
    expect(currentCard(state)?.seq).toBe(1);
    expect(state.feedback).toMatchObject({ choice: 1, seq: 1 });
    // Answering is blocked while feedback shows.
    expect(
      studyReducer(state, {
        answer: { prompt: "recall", remembered: true },
        type: "submit",
      })
    ).toBe(state);
    const next = studyReducer(state, { type: "advance" });
    expect(currentCard(next)?.seq).toBe(2);
  });

  it("holds a typed answer's result, and completes on moving on", () => {
    const state = run([
      { session: session([card(1, "type")]), type: "loaded" },
      { answer: { prompt: "type", typed: "кнога" }, type: "submit" },
      {
        answer: { prompt: "type", typed: "кнога" },
        at: 0,
        result: result({ completed: true, rating: "hard", typed: "slip" }),
        seq: 1,
        type: "saved",
      },
    ]);
    expect(state.status).toBe("studying");
    expect(state.feedback).toMatchObject({ choice: null, typed: "кнога" });
    expect(studyReducer(state, { type: "advance" }).status).toBe("complete");
  });

  it("completes after the last answer", () => {
    const state = run([
      { session: session([card(1, "recall")]), type: "loaded" },
      { type: "reveal" },
      { answer: { prompt: "recall", remembered: true }, type: "submit" },
      {
        answer: { prompt: "recall", remembered: true },
        at: 0,
        result: result({ completed: true, rating: "good", stage: "solid" }),
        seq: 1,
        type: "saved",
      },
    ]);
    expect(state.status).toBe("complete");
    expect(summary(state)).toMatchObject({ answered: 1, rememberedShare: 1 });
  });

  it("answers again as attempt 1 after an undo", () => {
    const answered = run([
      {
        session: session([card(1, "recall"), card(2, "recall")]),
        type: "loaded",
      },
      { answer: { prompt: "recall", remembered: false }, type: "submit" },
      {
        answer: { prompt: "recall", remembered: false },
        at: 0,
        result: result({ rating: "again" }),
        seq: 1,
        type: "saved",
      },
    ]);
    const undone = studyReducer(answered, {
      seq: 1,
      session: session([card(1, "recall"), card(2, "recall")]),
      type: "undone",
    });
    expect(undone.undo).toBeNull();
    expect(undone.answered).toEqual([]);
    expect(currentCard(undone)?.seq).toBe(1);
    const resubmitted = studyReducer(undone, {
      answer: { prompt: "recall", remembered: true },
      type: "submit",
    });
    expect(resubmitted.saving).toMatchObject([{ attempt: 1, seq: 1 }]);
    const saved = studyReducer(resubmitted, {
      answer: { prompt: "recall", remembered: true },
      at: 0,
      result: result({ attempt: 1, rating: "good" }),
      seq: 1,
      type: "saved",
    });
    // A corrected answer can't be undone again.
    expect(saved.undo).toBeNull();
  });

  it("moves past a word set aside, and ends a round left empty", () => {
    const loaded = run([
      {
        session: session([card(1, "recall"), card(2, "recall", 7)]),
        type: "loaded",
      },
      { type: "reveal" },
    ]);
    const aside = studyReducer(loaded, {
      session: session([
        { ...card(1, "recall"), answered: true },
        card(2, "recall", 7),
      ]),
      type: "setAside",
    });
    expect(aside.revealed).toBe(false);
    expect(currentCard(aside)?.seq).toBe(2);
    const empty = studyReducer(aside, {
      session: {
        ...session([
          { ...card(1, "recall"), answered: true },
          { ...card(2, "recall", 7), answered: true },
        ]),
        status: "completed",
      },
      type: "setAside",
    });
    expect(empty.status).toBe("complete");
  });

  it("counts intros as new words for the end screen", () => {
    const state = run([
      {
        session: session([card(1, "intro"), card(2, "recall")]),
        type: "loaded",
      },
      { answer: { choice: "learn", prompt: "intro" }, type: "submit" },
      {
        answer: { choice: "learn", prompt: "intro" },
        at: 0,
        result: result(),
        seq: 1,
        type: "saved",
      },
    ]);
    expect(summary(state).newWords.map((w) => w.id)).toEqual([1]);
    expect(summary(state).rememberedShare).toBeNull();
  });

  it("shows where each word landed, and which way it moved", () => {
    const loaded = run([
      {
        session: session([
          card(1, "intro"),
          card(2, "recall"),
          card(3, "recall"),
        ]),
        type: "loaded",
      },
    ]);
    const answer = (
      state: typeof loaded,
      seq: number,
      previousStage: AnswerResult["stage"],
      stage: AnswerResult["stage"]
    ) =>
      studyReducer(
        studyReducer(state, {
          answer: { prompt: "recall", remembered: true },
          type: "submit",
        }),
        {
          answer: { prompt: "recall", remembered: true },
          at: 0,
          result: result({ previousStage, seq, stage }),
          seq,
          type: "saved",
        }
      );
    let state = answer(loaded, 1, "new", "learning");
    state = answer(state, 2, "growing", "solid");
    state = answer(state, 3, "solid", "learning");
    expect(
      landings(state).map((landing) => [
        landing.word.id,
        landing.stage,
        landing.moved,
      ])
    ).toEqual([
      [1, "learning", "arrived"],
      [2, "solid", "up"],
      [3, "learning", "down"],
    ]);
  });
});
