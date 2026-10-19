import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { signUp as newLearner } from "./accounts";

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";

function post(pathname: string, body: unknown, cookie?: string) {
  return exports.default.fetch(`${BASE}${pathname}`, {
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    method: "POST",
  });
}

function sessionCookie(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

/** The session token alone, without the session cache cookie. */
const tokenOnly = (cookie: string) =>
  cookie
    .split("; ")
    .filter((part) => part.includes("session_token"))
    .join("; ");

describe("server", () => {
  it("answers the health check over oRPC", async () => {
    const response = await post("/rpc/healthCheck", {});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ json: "OK" });
  });

  it("allows only configured origins", async () => {
    const allowed = await exports.default.fetch(`${BASE}/rpc/healthCheck`, {
      headers: { Origin: ORIGIN },
      method: "OPTIONS",
    });
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);

    const blocked = await exports.default.fetch(`${BASE}/rpc/healthCheck`, {
      headers: { Origin: "https://evil.example" },
      method: "OPTIONS",
    });
    expect(blocked.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("rejects protected procedures without a session", async () => {
    const response = await post("/rpc/me", {});
    expect(response.status).toBe(401);
  });

  it("has no guest sign-in", async () => {
    const signIn = await post("/api/auth/sign-in/anonymous", {});
    expect(signIn.status).toBe(404);
  });

  it("signs up with email and password and sets a Lax cookie", async () => {
    const signUp = await post("/api/auth/sign-up/email", {
      email: "learner@example.com",
      name: "Learner",
      password: "correct horse battery",
    });
    expect(signUp.status).toBe(200);
    const setCookie = signUp.headers.getSetCookie().join("\n");
    expect(setCookie).toMatch(/SameSite=Lax/iu);

    const me = await post("/rpc/me", {}, sessionCookie(signUp));
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({
      json: { email: "learner@example.com" },
    });
  });
});

describe("session cache", () => {
  it("refuses an ended session at once, though its cache lives on", async () => {
    const cookie = sessionCookie(await newLearner());
    expect(cookie).toMatch(/session_data=/u);
    const response = await post("/rpc/me", {}, cookie);
    const me = (await response.json()) as { json: { id: string } };
    // As Settings, Devices does to another device's session.
    await env.DB.prepare("delete from session where user_id = ?")
      .bind(me.json.id)
      .run();

    const read = await post("/rpc/profile/get", {}, cookie);
    expect(read.status).toBe(401);
    // The cache goes too, so the app's next session check signs out.
    expect(read.headers.getSetCookie().join("\n")).toMatch(
      /session_data=; Max-Age=0/u
    );

    const write = await post(
      "/rpc/profile/skipOnboarding",
      { timeZone: "Europe/London" },
      cookie
    );
    expect(write.status).toBe(401);
    const profile = await env.DB.prepare(
      "select onboarded_at from learner_profile where user_id = ?"
    )
      .bind(me.json.id)
      .first<{ onboarded_at: number | null }>();
    expect(profile?.onboarded_at ?? null).toBeNull();
  });

  it("renews the cache cookie on API calls", async () => {
    const cookie = tokenOnly(sessionCookie(await newLearner()));
    const response = await post("/rpc/profile/get", {}, cookie);
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie().join("\n")).toMatch(
      /session_data=/u
    );
  });
});

describe("security headers", () => {
  it("marks API responses as unframeable and not sniffable", async () => {
    const response = await post("/rpc/healthCheck", {});
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe(
      "same-site"
    );
  });
});
