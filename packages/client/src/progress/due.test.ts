import { describe, expect, it } from "vitest";

import { dueLabel } from "./due";

const ZONE = "Europe/London";
// Sunday 18 October 2026, 09:00 in London.
const now = new Date("2026-10-18T08:00:00Z");
const at = (iso: string) => dueLabel(new Date(iso), now, ZONE);

describe("dueLabel", () => {
  it("says when a word comes back in plain words", () => {
    expect(at("2026-10-18T07:00:00Z")).toBe("Due now");
    expect(at("2026-10-18T20:00:00Z")).toBe("Later today");
    expect(at("2026-10-19T06:00:00Z")).toBe("Tomorrow");
    expect(at("2026-10-22T10:00:00Z")).toBe("Thursday");
    expect(at("2026-11-02T10:00:00Z")).toBe("2 Nov");
    expect(at("2027-01-05T10:00:00Z")).toBe("5 Jan 2027");
  });
});
