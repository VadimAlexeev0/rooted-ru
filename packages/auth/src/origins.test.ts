import { describe, expect, it } from "vitest";

import { parseOrigins } from "./origins";

describe("parseOrigins", () => {
  it("splits, trims and drops empty entries", () => {
    expect(parseOrigins(" https://rootedrussian.com, ,exp:// ")).toEqual([
      "https://rootedrussian.com",
      "exp://",
    ]);
  });

  it("removes duplicates", () => {
    expect(parseOrigins("http://localhost:3001,http://localhost:3001")).toEqual(
      ["http://localhost:3001"]
    );
  });

  it("returns an empty list for an empty value", () => {
    expect(parseOrigins("")).toEqual([]);
  });
});
