import { describe, expect, it } from "vitest";

import { emailReminderDetail, reminderHours } from "./reminders";

describe("reminder email copy", () => {
  it("offers whole hours, keeping the learner's own", () => {
    expect(reminderHours(18).map((hour) => hour.label)).toContain("18:00");
    expect(reminderHours(18)).toHaveLength(18);
    expect(reminderHours(3)[0]).toEqual({ label: "3:00", value: "3" });
  });

  it("asks for a confirmed address before any are sent", () => {
    const on = { email: true, hour: 8 };
    expect(emailReminderDetail(on, true)).toBe(
      "8:00 your time, on days words are due"
    );
    expect(emailReminderDetail(on, false)).toContain("Confirm your email");
    expect(emailReminderDetail({ email: false, hour: 8 }, false)).toBe("Off");
  });
});
