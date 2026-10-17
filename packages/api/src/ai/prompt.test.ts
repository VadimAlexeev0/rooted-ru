import { describe, expect, it } from "vitest";

import {
  MAX_NOTE,
  enrichMessage,
  fixLookalikes,
  parseEnrichment,
} from "./prompt";
import type { EnrichInput } from "./prompt";

const zamok: EnrichInput = {
  aspect: null,
  aspectPartners: [],
  forms: [
    { form: "замо́к", tags: ["nominative", "singular"] },
    { form: "замка́", tags: ["genitive", "singular"] },
  ],
  frequencyRank: 100,
  gender: "masculine",
  id: 7,
  lemma: "замо́к",
  others: [{ gloss: "castle", lemma: "за́мок", pos: "noun" }],
  pos: "noun",
  senses: [
    { gloss: "lock", labels: [] },
    { gloss: "padlock", labels: ["rare"] },
  ].map((s, position) => ({ ...s, position })),
  sentences: [
    { en: "The lock is broken.", id: 70, ru: "Замо́к сло́ман." },
    { en: "Bad", id: 71, ru: "Плохо" },
  ],
};

const answer = (words: unknown[]) => JSON.stringify({ words });

describe("enrichment prompt", () => {
  it("sends senses by number, with their labels, and the stressed forms", () => {
    const sent = JSON.parse(enrichMessage([zamok])) as {
      words: {
        forms: string[];
        part_of_speech: string;
        senses: { n: number; gloss: string }[];
      }[];
    };
    expect(sent.words[0]?.part_of_speech).toBe("noun");
    expect(sent.words[0]?.senses).toEqual([
      { gloss: "lock", n: 0 },
      { gloss: "(rare) padlock", n: 1 },
    ]);
    expect(sent.words[0]?.forms).toEqual([
      "замо́к (nominative singular)",
      "замка́ (genitive singular)",
    ]);
  });

  it("reads glosses as a list of senses", () => {
    const [out] = parseEnrichment(
      answer([
        {
          card_sentence: null,
          flags: [],
          glosses: [
            { gloss: "lock", n: 0 },
            { gloss: "padlock", n: 1 },
          ],
          hide_sentences: [],
          id: 7,
          usage_note: null,
        },
      ]),
      [zamok]
    );
    expect(out?.glosses).toEqual({ "0": "lock", "1": "padlock" });
  });

  it("keeps only what matches the input", () => {
    const [out] = parseEnrichment(
      answer([
        {
          card_sentence: 71,
          flags: [{ kind: "stress", note: "  Stress   looks off. " }],
          glosses: { "0": " a lock ", "1": "x".repeat(200), "5": "nothing" },
          hide_sentences: [71, 70, 99],
          id: 7,
          usage_note: "Takes на: закры́ть на замо́к.",
        },
      ]),
      [zamok]
    );
    expect(out).toEqual({
      cardSentenceId: 71,
      cefr: null,
      cognate: false,
      collocations: [],
      confusables: [],
      draftSentence: null,
      emoji: null,
      falseFriend: null,
      flags: [{ kind: "stress", note: "Stress looks off." }],
      glosses: { "0": "a lock" },
      government: [],
      hiddenSentenceIds: [70],
      register: null,
      senseRanks: {},
      situations: [],
      themes: [],
      usageNote: "Takes на: закры́ть на замо́к.",
      wordId: 7,
    });
  });

  it("reads ranks, level, patterns, themes and the rest", () => {
    const [out] = parseEnrichment(
      answer([
        {
          card_sentence: null,
          cefr: "B1",
          cognate: false,
          collocations: [
            { en: "to lock", ru: "закры́ть на замо́к" },
            { en: "", ru: "пусто́й" },
            { en: "without a lock", ru: "без замка́" },
            { en: "a strong door", ru: "кре́пкая дверь" },
          ],
          confusables: [
            { lemma: "за́мок", note: "за́мок is a castle." },
            { lemma: "замо́к", note: "Itself." },
          ],
          draft_sentence: { en: "The lock is new.", ru: "Замо́к но́вый." },
          emoji: "🔒",
          false_friend: null,
          glosses: [
            { gloss: "lock", n: 0, rank: "core" },
            { gloss: "padlock", n: 1, rank: "sometimes" },
          ],
          government: ["замо́к от чего́ (+ genitive)"],
          hide_sentences: [],
          id: 7,
          register: "neutral",
          situations: ["housing", "nowhere"],
          themes: ["home", "home", "not-a-theme"],
          usage_note: null,
        },
      ]),
      [zamok]
    );
    expect(out).toMatchObject({
      cefr: "B1",
      // The last one doesn't contain the word.
      collocations: [
        { en: "to lock", ru: "закры́ть на замо́к" },
        { en: "without a lock", ru: "без замка́" },
      ],
      confusables: [{ lemma: "за́мок", note: "за́мок is a castle." }],
      draftSentence: { en: "The lock is new.", ru: "Замо́к но́вый." },
      emoji: "🔒",
      government: ["замо́к от чего́ (+ genitive)"],
      register: "neutral",
      senseRanks: { "0": "core" },
      situations: ["housing"],
      themes: ["home"],
    });
  });

  it("drops a draft sentence when a card sentence was picked, and text that isn't one emoji", () => {
    const [out] = parseEnrichment(
      answer([
        {
          card_sentence: 70,
          cefr: "Z9",
          draft_sentence: { en: "The lock is new.", ru: "Замо́к но́вый." },
          emoji: "🔒🔑",
          glosses: [],
          id: 7,
        },
      ]),
      [zamok]
    );
    expect(out).toMatchObject({ cefr: null, draftSentence: null, emoji: null });
    const [family] = parseEnrichment(answer([{ emoji: "👨‍👩‍👧", id: 7 }]), [zamok]);
    expect(family?.emoji).toBe("👨‍👩‍👧");
  });

  it("drops an overlong note and a flag kind the model may not use", () => {
    const [out] = parseEnrichment(
      answer([
        {
          flags: [{ kind: "refused", note: "Declined." }],
          glosses: { "0": "a lock" },
          id: 7,
          usage_note: "y".repeat(MAX_NOTE + 1),
        },
      ]),
      [zamok]
    );
    expect(out).toMatchObject({
      flags: [],
      glosses: { "0": "a lock" },
      usageNote: null,
    });
  });

  it("never glosses a grammar heading", () => {
    const [out] = parseEnrichment(
      answer([{ glosses: { "0": "in", "1": "in, at" }, id: 7 }]),
      [
        {
          ...zamok,
          senses: [
            { gloss: "[with prepositional]", labels: [], position: 0 },
            { gloss: "in, at, on", labels: [], position: 1 },
          ],
        },
      ]
    );
    expect(out?.glosses).toEqual({ "1": "in, at" });
  });

  it("drops a stress flag on a one-syllable lemma", () => {
    const [out] = parseEnrichment(
      answer([
        { flags: [{ kind: "stress", note: "Should be вста́ть." }], id: 7 },
      ]),
      [{ ...zamok, lemma: "встать" }]
    );
    expect(out?.flags).toEqual([]);
  });

  it("returns nothing for broken JSON or unknown words", () => {
    expect(parseEnrichment("{", [zamok])).toEqual([]);
    expect(parseEnrichment(answer([{ id: 8 }]), [zamok])).toEqual([]);
  });

  it("swaps Latin look-alikes for Cyrillic in Russian words only", () => {
    expect(fixLookalikes("вставáть and a coat")).toBe(
      "встава\u0301ть and a coat"
    );
    expect(fixLookalikes("тeкст")).toBe("текст");
  });
});
