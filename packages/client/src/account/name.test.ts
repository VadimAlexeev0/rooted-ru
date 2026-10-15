import { describe, expect, it } from "vitest";

import { displayName } from "./name";

describe("displayName", () => {
  it("keeps a real name", () => {
    expect(displayName({ name: " Sam " })).toBe("Sam");
  });

  it("hides the guest placeholder and empty names", () => {
    expect(displayName({ name: "Anonymous" })).toBeNull();
    expect(displayName({ name: "" })).toBeNull();
    expect(displayName({})).toBeNull();
  });
});
