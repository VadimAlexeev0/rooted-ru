import { describe, expect, it } from "vitest";

import { feedbackLine } from "./announce";

const options = [{ gloss: "book" }, { gloss: "to read" }];
const graded = { correct: null, correctOption: null, typed: null };

describe("feedbackLine", () => {
  it("says right for a right pick or an exact typing", () => {
    expect(
      feedbackLine({ ...graded, correct: true, correctOption: 0 }, options, "")
    ).toBe("Right.");
    expect(feedbackLine({ ...graded, typed: "exact" }, [], "книга")).toBe(
      "Right."
    );
  });

  it("names the right meaning after a wrong pick", () => {
    expect(
      feedbackLine({ ...graded, correct: false, correctOption: 1 }, options, "")
    ).toBe("Not quite. It means to read.");
  });

  it("names the word after a typed slip or miss", () => {
    expect(feedbackLine({ ...graded, typed: "slip" }, [], "книга")).toBe(
      "Nearly. The word is книга."
    );
    expect(feedbackLine({ ...graded, typed: "wrong" }, [], "книга")).toBe(
      "The word is книга."
    );
  });
});
