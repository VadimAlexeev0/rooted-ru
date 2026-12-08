import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { LEAKED_PASSWORD, newAccount, signUp as newLearner } from "./accounts";
import { totpCode } from "./totp";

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

async function statusOf(pathname: string, cookie?: string) {
  const response = await post(pathname, {}, cookie);
  return response.status;
}

/** A healthCheck POST's status, from a page on this origin (or none). */
async function statusFrom(origin?: string) {
  const response = await exports.default.fetch(`${BASE}/rpc/healthCheck`, {
    body: JSON.stringify({}),
    headers: {
      "Content-Type": "application/json",
      ...(origin ? { Origin: origin } : {}),
    },
    method: "POST",
  });
  return response.status;
}

/** A learner promoted to admin, and their password. */
async function newAdmin() {
  const account = newAccount("Admin");
  const cookie = sessionCookie(await post("/api/auth/sign-up/email", account));
  const response = await post("/rpc/me", {}, cookie);
  const me = (await response.json()) as { json: { id: string } };
  await env.DB.prepare("update user set role = 'admin' where id = ?")
    .bind(me.json.id)
    .run();
  return { account, cookie };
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

  it("refuses API POSTs from other sites", async () => {
    expect(await statusFrom("https://evil.example")).toBe(403);
    expect(await statusFrom(ORIGIN)).toBe(200);
    // The API's own reference page, and the native app, which sends none.
    expect(await statusFrom(BASE)).toBe(200);
    expect(await statusFrom()).toBe(200);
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

describe("passwords", () => {
  it("refuses one known from a data breach", async () => {
    const response = await post("/api/auth/sign-up/email", {
      ...newAccount(),
      password: LEAKED_PASSWORD,
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: "PASSWORD_COMPROMISED",
    });
  });
});

describe("email limits", () => {
  it("sends one address a few reset emails an hour, from any address", async () => {
    const email = `flooded-${crypto.randomUUID()}@example.com`;
    const statuses: number[] = [];
    for (const ip of ["10.9.0.1", "10.9.0.2", "10.9.0.3", "10.9.0.4"]) {
      // oxlint-disable-next-line no-await-in-loop -- requests follow each other
      const response = await exports.default.fetch(
        `${BASE}/api/auth/request-password-reset`,
        {
          body: JSON.stringify({
            email,
            redirectTo: `${ORIGIN}/reset-password`,
          }),
          headers: {
            "Content-Type": "application/json",
            Origin: ORIGIN,
            "cf-connecting-ip": ip,
          },
          method: "POST",
        }
      );
      statuses.push(response.status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });
});

describe("two-factor sign-in", () => {
  it("gates admin until an authenticator is confirmed", async () => {
    const { account, cookie } = await newAdmin();
    expect(await statusOf("/rpc/admin/overview", cookie)).toBe(403);
    // Better Auth's own admin endpoints too.
    const ban = await post(
      "/api/auth/admin/ban-user",
      { userId: "nobody" },
      cookie
    );
    expect(ban.status).toBe(403);
    expect(await ban.json()).toMatchObject({ code: "TWO_FACTOR_REQUIRED" });

    const enable = await post(
      "/api/auth/two-factor/enable",
      { password: account.password },
      cookie
    );
    expect(enable.status).toBe(200);
    const { backupCodes, totpURI } = (await enable.json()) as {
      backupCodes: string[];
      totpURI: string;
    };
    expect(totpURI).toMatch(/^otpauth:\/\/totp\/Rooted%20Russian:/u);
    // Not on until the first code is confirmed.
    expect(await statusOf("/rpc/admin/overview", cookie)).toBe(403);

    const verify = await post(
      "/api/auth/two-factor/verify-totp",
      { code: await totpCode(totpURI) },
      cookie
    );
    expect(verify.status).toBe(200);
    // Confirming swaps the session for one that knows two-factor is on.
    const admin = sessionCookie(verify);
    expect(await statusOf("/rpc/admin/overview", admin)).toBe(200);

    // The next sign-in stops at the second step, without a session.
    const signIn = await post("/api/auth/sign-in/email", {
      email: account.email,
      password: account.password,
    });
    expect(await signIn.json()).toMatchObject({
      twoFactorMethods: ["totp"],
      twoFactorRedirect: true,
    });
    const pending = sessionCookie(signIn);
    expect(pending).not.toMatch(/session_token=[^;]/u);
    expect(await statusOf("/rpc/me", pending)).toBe(401);

    const wrong = await post(
      "/api/auth/two-factor/verify-backup-code",
      { code: "not-a-code" },
      pending
    );
    expect(wrong.status).toBe(401);
    const backup = await post(
      "/api/auth/two-factor/verify-backup-code",
      { code: backupCodes[0] },
      pending
    );
    expect(backup.status).toBe(200);
    expect(await statusOf("/rpc/me", sessionCookie(backup))).toBe(200);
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
