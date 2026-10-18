import { describe, expect, it } from "vitest";

import { resetPasswordEmail, verifyEmail, reminderEmail } from "./emails";

describe("account emails", () => {
  it("puts the link in both the text and the html", () => {
    const url = "https://api.example.com/reset/abc?callbackURL=x";
    for (const email of [resetPasswordEmail(url), verifyEmail(url)]) {
      expect(email.text).toContain(url);
      expect(email.html).toContain(url);
      expect(email.subject).toMatch(/Rooted Russian/u);
    }
  });

  it("escapes the link in the html", () => {
    const email = resetPasswordEmail('https://x.example/?a=1&b="2"');
    expect(email.html).toContain("a=1&amp;b=&quot;2&quot;");
    expect(email.html).not.toContain('b="2"');
  });
});

describe("the reminder email", () => {
  const email = reminderEmail({
    due: 12,
    name: "Sam",
    settingsUrl: "https://rootedrussian.com/settings",
    todayUrl: "https://rootedrussian.com/today",
    unsubscribeUrl: "https://api.rootedrussian.com/email/unsubscribe?u=1&t=a",
  });

  it("says how many words are due and links to the round", () => {
    expect(email.subject).toBe("12 words are ready for review");
    expect(email.text).toContain("https://rootedrussian.com/today");
    expect(email.html).toContain("Sam, your round is ready");
  });

  it("offers one-click unsubscribe to mail apps, and a link", () => {
    expect(email.headers).toEqual({
      "List-Unsubscribe":
        "<https://api.rootedrussian.com/email/unsubscribe?u=1&t=a>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(email.html).toContain("unsubscribe?u=1&amp;t=a");
  });
});
