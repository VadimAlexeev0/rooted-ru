import { describe, expect, it } from "vitest";

import { loadProblem } from "./online";

describe("loadProblem", () => {
  it("says offline before anything else", () => {
    expect(loadProblem({ code: "UNAUTHORIZED" }, false)).toBe("offline");
  });

  it("asks to reconnect when the session was refused", () => {
    expect(loadProblem({ code: "UNAUTHORIZED" }, true)).toBe("signedOut");
  });

  it("falls back to a plain failure", () => {
    expect(loadProblem(new Error("boom"), true)).toBe("failed");
    expect(loadProblem(null, true)).toBe("failed");
  });
});
