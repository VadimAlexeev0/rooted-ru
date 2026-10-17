import { describe, expect, it } from "vitest";

import { aspectQuestion } from "./aspect";
import { caseForms, caseQuestion, parsePattern, usablePatterns } from "./case";
import { confusableQuestion } from "./confusable";
import { genderByEnding, genderNote, genderQuestions } from "./gender";
import { BOARD_SIZE, matchBoards, rootBoards } from "./match";
import { phraseQuestion } from "./phrase";
import type { PoolWord } from "./pool";
import { stressQuestion } from "./stress";
import type { FormRow } from "./text";
import { choices, findForm, formWith, stressTarget, withGap } from "./text";
import { GAP } from "./types";

/** A repeatable random source, so every run deals the same question. */
function seeded(seed = 7) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

const word = (over: Partial<PoolWord> & { id: number; lemma: string }) => ({
  animate: null,
  aspect: null,
  gender: null,
  gloss: `gloss ${over.id}`,
  pos: "noun",
  slug: `w${over.id}`,
  ...over,
});

const CASE_TAGS = [
  "nominative",
  "genitive",
  "dative",
  "accusative",
  "instrumental",
  "prepositional",
];
const table = (...forms: string[]): FormRow[] =>
  forms.map((form, index) => ({
    form,
    tags: [CASE_TAGS[index] ?? "", "singular"],
  }));

const brat = table("брат", "бра́та", "бра́ту", "бра́та", "бра́том", "бра́те");
const ruka = table("рука́", "руки́", "руке́", "ру́ку", "руко́й", "руке́");

describe("text helpers", () => {
  it("finds a word's form in a line, whatever its stress and ё", () => {
    const found = findForm("Это моему́ бра́ту.", "брат", brat);
    expect(found?.token.text).toBe("бра́ту");
    expect(found?.tagsets).toEqual([["dative", "singular"]]);
    expect(findForm("Это сестра.", "брат", brat)).toBeNull();
  });

  it("keeps every tag set a spelling has", () => {
    expect(findForm("вижу бра́та", "брат", brat)?.tagsets).toEqual([
      ["genitive", "singular"],
      ["accusative", "singular"],
    ]);
  });

  it("gets the same form of another word, or the lemma for []", () => {
    expect(formWith("рука́", ruka, [["dative", "singular"]])).toBe("руке́");
    expect(formWith("в", [], [[]])).toBe("в");
    expect(formWith("рука́", ruka, [["dative", "plural"]])).toBeNull();
  });

  it("puts the gap where the token was", () => {
    const found = findForm("Помоги бра́ту!", "брат", brat);
    expect(found && withGap("Помоги бра́ту!", found.token, GAP)).toBe(
      "Помоги ___!"
    );
  });

  it("turns a stressed word into vowels to tap", () => {
    expect(stressTarget("ру́ку")).toEqual({
      answers: [1],
      text: "руку",
      vowels: [1, 3],
    });
    // One vowel, ё and phrases make poor questions.
    expect(stressTarget("дом")).toBeNull();
    expect(stressTarget("ребёнок")).toBeNull();
    expect(stressTarget("бу́ду де́лать")).toBeNull();
  });

  it("merges options spelled alike and marks the right ones", () => {
    const { answers, options } = choices(
      ["бра́та"],
      ["брата", "бра́ту"],
      seeded()
    );
    expect(options).toHaveLength(2);
    expect(answers.map((index) => options[index])).toEqual(["бра́та"]);
  });
});

describe("Match", () => {
  it("deals boards of distinct meanings", () => {
    const pool = Array.from({ length: 17 }, (_, index) =>
      word({
        id: index,
        lemma: `слово${index}`,
        ...(index === 3 ? { gloss: "gloss 2" } : {}),
      })
    );
    const boards = matchBoards(pool);
    expect(boards).toHaveLength(3);
    expect(boards.every((board) => board.pairs.length === BOARD_SIZE)).toBe(
      true
    );
    const glosses = boards.flatMap((board) => board.pairs.map((p) => p.gloss));
    expect(new Set(glosses).size).toBe(glosses.length);
  });

  it("deals nothing for fewer than three words", () => {
    expect(matchBoards([word({ id: 1, lemma: "да" })])).toEqual([]);
  });

  it("builds root boards from families of four or more", () => {
    const family = ["вы́ход", "вход", "перехо́д", "ходи́ть", "уходи́ть"].map(
      (lemma, index) => ({
        gloss: `meaning ${index}`,
        lemma,
        root: "ход",
        rootId: 1,
        slug: `h${index}`,
        wordId: index + 10,
      })
    );
    const small = family.slice(0, 3).map((row) => ({ ...row, rootId: 2 }));
    const boards = rootBoards(
      [2, 1],
      [...family, ...small],
      new Set([13]),
      seeded()
    );
    expect(boards).toHaveLength(1);
    expect(boards[0]?.heading).toBe("ход");
    // The studied word leads its board.
    expect(boards[0]?.pairs[0]?.lemma).toBe("ходи́ть");
  });
});

describe("Tap the stress", () => {
  it("prefers a form whose stress moves", () => {
    const question = stressQuestion(
      word({ gloss: "hand", id: 1, lemma: "рука́" }),
      ruka,
      () => 0
    );
    expect(question?.text).toBe("руку");
    expect(question?.en).toBe("hand · accusative singular");
  });

  it("falls back to the lemma", () => {
    const question = stressQuestion(
      word({ gloss: "milk", id: 2, lemma: "молоко́" }),
      [],
      seeded()
    );
    expect(question).toMatchObject({ answers: [5], text: "молоко" });
  });
});

describe("Gender sort", () => {
  it("knows the endings and their exceptions", () => {
    expect(genderByEnding("ко́мната")).toBe("feminine");
    expect(genderByEnding("и́мя")).toBe("neuter");
    expect(genderByEnding("дверь")).toBeNull();
    expect(genderNote("па́па", "masculine")).toMatch(/exception/u);
    expect(genderNote("дверь", "feminine")).toMatch(/-ь/u);
  });

  it("asks exceptions first and only for gendered nouns", () => {
    const questions = genderQuestions(
      [
        word({ gender: "masculine", id: 1, lemma: "па́па" }),
        word({ gender: "feminine", id: 2, lemma: "ма́ма" }),
        word({ gender: "common", id: 3, lemma: "сирота́" }),
        word({ id: 4, lemma: "де́лать", pos: "verb" }),
      ],
      seeded()
    );
    expect(questions.map((q) => q.wordId).toSorted()).toEqual([1, 2]);
    const papa = questions.find((q) => q.wordId === 1);
    expect(papa?.answers.map((index) => papa.options[index])).toEqual(["он"]);
  });
});

describe("Case trainer", () => {
  it("parses government patterns", () => {
    expect(parsePattern("помога́ть кому́ (+ dative)")).toEqual({
      case: "dative",
      note: null,
      ru: "помога́ть ___",
      slot: "person",
    });
    expect(parsePattern("на что (+ accusative: onto, to, for)")).toMatchObject({
      note: "onto, to, for",
      slot: "thing",
    });
    expect(parsePattern("быть кем/чем (+ instrumental)")?.slot).toBe("any");
    expect(parsePattern("something odd")).toBeNull();
    expect(parsePattern("ждать (+ genitive)")).toBeNull();
  });

  it("drops patterns that would be ambiguous without a note", () => {
    expect(
      usablePatterns(["во что (+ accusative)", "в чём (+ prepositional)"])
    ).toEqual([]);
    expect(
      usablePatterns([
        "на что (+ accusative: onto)",
        "на чём (+ prepositional: on, at)",
      ])
    ).toHaveLength(2);
  });

  it("needs a full singular table without a locative", () => {
    expect(caseForms(brat)?.get("instrumental")).toBe("бра́том");
    expect(
      caseForms([...brat, { form: "лесу́", tags: ["locative", "singular"] }])
    ).toBeNull();
  });

  it("asks for the noun in the pattern's case", () => {
    const pattern = parsePattern("помога́ть кому́ (+ dative)");
    const question =
      pattern &&
      caseQuestion(
        word({ gloss: "help", id: 1, lemma: "помога́ть", pos: "verb" }),
        pattern,
        { animate: true, forms: brat, gloss: "brother", id: 2, lemma: "брат" },
        seeded()
      );
    expect(question?.answers.map((index) => question.options[index])).toEqual([
      "бра́ту",
    ]);
    expect(question?.hint).toBe("Use брат (brother)");
    expect(new Set(question?.options).size).toBe(question?.options.length);
  });
});

describe("Phrase builder", () => {
  const nouns = [
    {
      forms: table(
        "реше́ние",
        "реше́ния",
        "реше́нию",
        "реше́ние",
        "реше́нием",
        "реше́нии"
      ),
      word: word({ id: 1, lemma: "реше́ние" }),
    },
    { forms: brat, word: word({ id: 2, lemma: "брат" }) },
    { forms: ruka, word: word({ id: 3, lemma: "рука́" }) },
    {
      forms: table("дом", "до́ма", "до́му", "дом", "до́мом", "до́ме"),
      word: word({ id: 4, lemma: "дом" }),
    },
  ];

  it("blanks the studied word and offers others in the same form", () => {
    const question = phraseQuestion(
      nouns[0] as (typeof nouns)[0],
      { en: "make a decision", ru: "приня́ть реше́ние" },
      nouns,
      seeded()
    );
    expect(question?.ru).toBe("приня́ть ___");
    expect(question?.options).toHaveLength(4);
    expect(question?.answers.map((index) => question.options[index])).toEqual([
      "реше́ние",
    ]);
  });

  it("skips a phrase without the word in it", () => {
    expect(
      phraseQuestion(
        nouns[0] as (typeof nouns)[0],
        { en: "at home", ru: "до́ма" },
        nouns,
        seeded()
      )
    ).toBeNull();
  });
});

describe("Easily confused", () => {
  it("offers the sentence's word and its look-alike in the same form", () => {
    const question = confusableQuestion(
      { forms: [], word: word({ id: 1, lemma: "в", pos: "prep" }) },
      { forms: [], lemma: "на" },
      "в for inside, на for surfaces",
      { en: "I'm at home.", ru: "Я в до́ме." },
      seeded()
    );
    expect(question?.ru).toBe("Я ___ до́ме.");
    expect(question?.options.toSorted()).toEqual(["в", "на"]);
    expect(question?.explain).toBe("в for inside, на for surfaces");
  });
});

describe("Aspect partners", () => {
  it("asks for the partner among look-alikes of that aspect", () => {
    const question = aspectQuestion(
      word({
        aspect: "imperfective",
        gloss: "do",
        id: 1,
        lemma: "де́лать",
        pos: "verb",
      }),
      [{ aspect: "perfective", id: 2, lemma: "сде́лать" }],
      [
        { aspect: "perfective", id: 2, lemma: "сде́лать" },
        { aspect: "perfective", id: 3, lemma: "сказа́ть" },
        { aspect: "perfective", id: 4, lemma: "сесть" },
        { aspect: "perfective", id: 5, lemma: "написа́ть" },
        { aspect: "imperfective", id: 6, lemma: "чита́ть" },
      ],
      seeded()
    );
    expect(question?.options).toHaveLength(4);
    expect(question?.options).not.toContain("чита́ть");
    expect(question?.answers.map((index) => question.options[index])).toEqual([
      "сде́лать",
    ]);
  });

  it("skips a verb without a partner", () => {
    expect(
      aspectQuestion(
        word({ aspect: "perfective", id: 1, lemma: "сесть", pos: "verb" }),
        [],
        [],
        seeded()
      )
    ).toBeNull();
  });
});
