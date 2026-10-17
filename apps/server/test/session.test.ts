import { SESSION_DAYS } from "@rooted-ru/auth";
import { describe, expect, it } from "vitest";

import { signUp } from "./accounts";

// Sessions last a year and renew while in use, so a learner studying
// every day is never asked to sign in again.

describe("sessions", () => {
  it("gives a new account a session that lasts a year", async () => {
    const response = await signUp();
    expect(response.status).toBe(200);
    const token = response.headers
      .getSetCookie()
      .find((cookie: string) => cookie.includes("session_token="));
    const maxAge = Number(
      /Max-Age=(?<seconds>\d+)/iu.exec(token ?? "")?.groups?.seconds
    );
    expect(maxAge).toBe(SESSION_DAYS * 86_400);
  });
});
