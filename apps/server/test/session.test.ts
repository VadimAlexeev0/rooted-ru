import { SESSION_DAYS } from "@rooted-ru/auth";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// Spec §7.9: a guest has no password, so a lapsed session would strand
// their progress. Sessions last a year and renew while in use.

describe("sessions", () => {
  it("gives a guest a session that lasts a year", async () => {
    const response = await exports.default.fetch(
      "http://localhost:3000/api/auth/sign-in/anonymous",
      {
        body: "{}",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3001",
        },
        method: "POST",
      }
    );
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
