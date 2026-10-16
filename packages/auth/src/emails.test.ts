import { describe, expect, it } from "vitest";

import { resetPasswordEmail, verifyEmail } from "./emails";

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
