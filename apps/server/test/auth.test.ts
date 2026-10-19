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
  it("serves signed-in calls from the cache cookie", async () => {
    const cookie = sessionCookie(await newLearner());
    expect(cookie).toMatch(/session_data=/u);
    const response = await post("/rpc/me", {}, cookie);
    const me = (await response.json()) as { json: { id: string } };
    await env.DB.prepare("delete from session where user_id = ?")
      .bind(me.json.id)
      .run();
    // The session is gone, but its cached copy holds for up to five minutes.
    const cached = await post("/rpc/profile/get", {}, cookie);
    expect(cached.status).toBe(200);
    const looked = await post("/rpc/profile/get", {}, tokenOnly(cookie));
    expect(looked.status).toBe(401);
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
