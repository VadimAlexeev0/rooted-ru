import { describe, expect, it } from "vitest";

import { answerWords } from "./enrich";
import type { Chat } from "./model";
import type { EnrichInput } from "./prompt";

const input = (id: number): EnrichInput => ({
  aspect: null,
  aspectPartners: [],
  forms: [],
  frequencyRank: 100,
  gender: null,
  id,
  lemma: "дом",
  others: [],
  pos: "noun",
  senses: [{ gloss: "house", labels: [], position: 0 }],
  sentences: [],
});

describe("answerWords", () => {
  it("splits a cut-off answer and asks each half again", async () => {
    const asked: number[] = [];
    const chat: Chat = (_system, user) => {
      const { words } = JSON.parse(user) as { words: { id: number }[] };
      asked.push(words.length);
      const usage = { inputTokens: 1, outputTokens: 1 };
      if (words.length > 1) {
        return Promise.resolve({
          content: "{",
          costUsd: 0,
          truncated: true,
          usage,
        });
      }
      return Promise.resolve({
        content: JSON.stringify({ words: [{ id: words[0]?.id }] }),
        costUsd: 0,
        usage,
      });
    };
    const answers = await answerWords(chat, [input(1), input(2)]);
    expect(asked).toEqual([2, 1, 1]);
    expect(answers.outputs.map((o) => o.wordId)).toEqual([1, 2]);
    expect(answers.refusals).toEqual([]);
  });
});
