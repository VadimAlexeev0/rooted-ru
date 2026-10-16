import { describe, expect, it } from "vitest";

import { MAX_NOTE, enrichMessage, parseEnrichment } from "./prompt";
import type { EnrichInput } from "./prompt";

const zamok: EnrichInput = {
  aspect: null,
  edited: false,
  gender: "masculine",
  id: 7,
  lemma: "замо́к",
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
  it("sends senses by position, with their labels", () => {
    const sent = JSON.parse(enrichMessage([zamok])) as {
      words: { senses: { pos: number; gloss: string }[] }[];
    };
    expect(sent.words[0]?.senses).toEqual([
      { gloss: "lock", pos: 0 },
      { gloss: "(rare) padlock", pos: 1 },
    ]);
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
      flags: [{ kind: "stress", note: "Stress looks off." }],
      glosses: { "0": "a lock" },
      hiddenSentenceIds: [70],
      usageNote: "Takes на: закры́ть на замо́к.",
      wordId: 7,
    });
  });

  it("keeps an editor's glosses and drops an overlong note", () => {
    const [out] = parseEnrichment(
      answer([
        {
          glosses: { "0": "a lock" },
          id: 7,
          usage_note: "y".repeat(MAX_NOTE + 1),
        },
      ]),
      [{ ...zamok, edited: true }]
    );
    expect(out).toMatchObject({ glosses: {}, usageNote: null });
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

  it("returns nothing for broken JSON or unknown words", () => {
    expect(parseEnrichment("{", [zamok])).toEqual([]);
    expect(parseEnrichment(answer([{ id: 8 }]), [zamok])).toEqual([]);
  });
});
