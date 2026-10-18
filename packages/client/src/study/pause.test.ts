import { describe, expect, it } from "vitest";

import { backlogLine, pausedLine } from "./pause";

describe("pause copy", () => {
  it("says when a skipped word comes back", () => {
    expect(pausedLine("today")).toContain("back tomorrow");
    expect(pausedLine("known")).toContain("known");
  });

  it("mentions a backlog only when more is due than a round holds", () => {
    expect(backlogLine(null)).toBeNull();
    expect(backlogLine({ learning: 2, reviews: 18, waiting: 20 })).toBeNull();
    expect(backlogLine({ learning: 0, reviews: 20, waiting: 85 })).toContain(
      "85 words"
    );
  });
});
