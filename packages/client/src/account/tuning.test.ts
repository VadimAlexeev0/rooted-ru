import { describe, expect, it } from "vitest";

import { tuningDetail } from "./tuning";

describe("tuning copy", () => {
  it("says when tuning starts, and what it's built on once it has", () => {
    expect(tuningDetail({ fittedAt: null, on: true, reviews: null })).toContain(
      "400 reviews"
    );
    const fitted = {
      fittedAt: new Date("2027-03-12T03:00:00Z"),
      on: true,
      reviews: 1617,
    };
    expect(tuningDetail(fitted)).toBe(
      "Tuned to you from 1,617 reviews · 12 Mar"
    );
    expect(tuningDetail({ ...fitted, on: false })).toContain(
      "Standard schedule"
    );
  });
});
