import { describe, expect, it } from "vitest";

import { emptyMissing, remapMessage, remapWordIds } from "./transfer-ids";

const maps = {
  sentences: new Map([
    [501, 9501],
    [502, 9502],
  ]),
  words: new Map([[101, 7101]]),
};

describe("remapMessage", () => {
  it("remaps word and sentence ids in a request", () => {
    const missing = emptyMissing();
    const request = JSON.stringify({
      words: [
        {
          id: 101,
          lemma: "сиде́ть",
          sentences: [{ en: "x", id: 501, ru: "y" }],
        },
      ],
    });
    expect(JSON.parse(remapMessage(request, maps, missing))).toEqual({
      words: [
        {
          id: 7101,
          lemma: "сиде́ть",
          sentences: [{ en: "x", id: 9501, ru: "y" }],
        },
      ],
    });
    expect(missing.words.size + missing.sentences.size).toBe(0);
  });

  it("remaps the card and hidden sentences in an answer, keeping null", () => {
    const missing = emptyMissing();
    const answer = JSON.stringify({
      words: [
        { card_sentence: 501, hide_sentences: [502], id: 101 },
        { card_sentence: null, hide_sentences: [], id: 101 },
      ],
    });
    expect(JSON.parse(remapMessage(answer, maps, missing)).words).toEqual([
      { card_sentence: 9501, hide_sentences: [9502], id: 7101 },
      { card_sentence: null, hide_sentences: [], id: 7101 },
    ]);
  });

  it("reports ids the other database lacks", () => {
    const missing = emptyMissing();
    remapMessage(
      JSON.stringify({ words: [{ card_sentence: 600, id: 102 }] }),
      maps,
      missing
    );
    expect([...missing.words]).toEqual([102]);
    expect([...missing.sentences]).toEqual([600]);
  });

  it("leaves text that isn't an answer alone", () => {
    const missing = emptyMissing();
    expect(remapMessage('{"words": [{"id": 1', maps, missing)).toBe(
      '{"words": [{"id": 1'
    );
    expect(remapMessage("", maps, missing)).toBe("");
  });
});

describe("remapWordIds", () => {
  it("maps each id", () => {
    expect(remapWordIds([101], maps, emptyMissing())).toEqual([7101]);
  });
});
