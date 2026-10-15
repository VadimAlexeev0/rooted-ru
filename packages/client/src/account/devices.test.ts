import { describe, expect, it } from "vitest";

import { describeDevice, lastActive } from "./devices";

describe("devices", () => {
  it("names browsers, systems and the native app", () => {
    expect(
      describeDevice(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36"
      )
    ).toBe("Chrome on Windows");
    expect(
      describeDevice(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
      )
    ).toBe("Safari on iOS");
    expect(describeDevice("okhttp/4.12.0")).toBe("Android app");
    expect(describeDevice("RootedRussian/1 CFNetwork/1568 Darwin/24.0")).toBe(
      "iPhone app"
    );
    expect(describeDevice(null)).toBe("Unknown device");
  });

  it("says how long ago a session was used", () => {
    const now = new Date("2026-10-15T12:00:00Z");
    expect(lastActive("2026-10-15T11:58:00Z", now)).toBe("Active now");
    expect(lastActive("2026-10-15T09:00:00Z", now)).toBe("Active 3 hours ago");
    expect(lastActive("2026-10-14T10:00:00Z", now)).toBe("Active yesterday");
    expect(lastActive("2026-10-11T12:00:00Z", now)).toBe("Active 4 days ago");
    expect(lastActive("2026-10-15T11:20:00Z", now)).toBe(
      "Active 40 minutes ago"
    );
  });
});
