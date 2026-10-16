import { describe, expect, it } from "vitest";

import {
  areaPath,
  heatLevel,
  linePath,
  recentHistory,
  roughRank,
  sparkValues,
  stageShares,
  studiedDays,
  weeks,
} from "./charts";

describe("progress charts", () => {
  it("starts the sparkline at the first day with recall", () => {
    expect(sparkValues([0, 0, 2, 3, 5])).toEqual([2, 3, 5]);
    expect(sparkValues([0, 0, 0, 3, 5])).toEqual([]);
    expect(sparkValues([0, 0])).toEqual([]);
  });

  it("draws a line from the bottom left to the top right", () => {
    expect(linePath([0, 5, 10], { height: 10, width: 100 })).toBe(
      "M0.0 10.0 L50.0 5.0 L100.0 0.0"
    );
    expect(linePath([], { height: 10, width: 100 })).toBe("");
  });

  it("keeps a flat zero line on the baseline", () => {
    expect(linePath([0, 0], { height: 10, width: 10 })).toBe(
      "M0.0 10.0 L10.0 10.0"
    );
  });

  it("closes the area under the line", () => {
    expect(areaPath([1], { height: 10, width: 10 })).toBe(
      "M0.0 0.0 L10 10 L0 10 Z"
    );
  });

  it("buckets sessions per day", () => {
    expect([0, 1, 2, 3, 7].map(heatLevel)).toEqual([0, 1, 2, 3, 3]);
  });

  it("splits days into weeks", () => {
    expect(weeks([1, 2, 3, 4, 5, 6, 7, 8]).map((w) => w.length)).toEqual([
      7, 1,
    ]);
  });

  it("rounds the frontier rank to an honest figure", () => {
    expect(roughRank(1487)).toBe("1,500");
    expect(roughRank(312)).toBe("300");
    expect(roughRank(47)).toBe("50");
    expect(roughRank(12_400)).toBe("12,000");
    expect(roughRank(2)).toBe("10");
  });

  it("shares out the stages", () => {
    const shares = stageShares({
      growing: 1,
      learning: 3,
      rooted: 0,
      solid: 0,
    });
    expect(shares.map((s) => s.share)).toEqual([0.75, 0.25, 0, 0]);
    expect(
      stageShares({ growing: 0, learning: 0, rooted: 0, solid: 0 })[0]?.share
    ).toBe(0);
  });

  it("trims recall history to the first studied day, keeping two weeks", () => {
    const history = Array.from({ length: 90 }, (_, index) => ({
      recall: index >= 85 ? 5 : 0,
    }));
    expect(recentHistory(history)).toHaveLength(14);
    const longer = Array.from({ length: 90 }, (_, index) => ({
      recall: index >= 40 ? 5 : 0,
    }));
    expect(recentHistory(longer)).toHaveLength(50);
    expect(recentHistory([{ recall: 0 }, { recall: 0 }], 14)).toHaveLength(2);
    expect(studiedDays(history)).toBe(5);
  });
});
