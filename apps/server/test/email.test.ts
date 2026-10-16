import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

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

interface Sent {
  to: string;
  subject: string;
  text: string;
}

function captureEmail() {
  const sent: Sent[] = [];
  vi.spyOn(env.EMAIL, "send").mockImplementation((message) => {
    sent.push(message as unknown as Sent);
    return Promise.resolve({ messageId: "test" } as unknown as EmailSendResult);
  });
  return sent;
}

/** Waits for emails sent in the background after a response. */
async function waitFor(sent: Sent[], count: number) {
  await vi.waitFor(() => {
    expect(sent.length).toBeGreaterThanOrEqual(count);
  });
}

const linkIn = (text: string) => {
  const match = /https?:\/\/\S+/u.exec(text);
  if (!match) {
    throw new Error("no link in email");
  }
  return new URL(match[0]);
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("account email", () => {
  it("asks a new account to confirm its email, and the link confirms it", async () => {
    const sent = captureEmail();
    const signUp = await post("/api/auth/sign-up/email", {
      callbackURL: `${ORIGIN}/today`,
      email: "verify@example.com",
      name: "Verify",
      password: "correct horse battery",
    });
    expect(signUp.status).toBe(200);
    await waitFor(sent, 1);
    expect(sent[0]?.to).toBe("verify@example.com");
    expect(sent[0]?.subject).toMatch(/Confirm/u);

    const link = linkIn(sent[0]?.text ?? "");
    const verify = await exports.default.fetch(link.toString(), {
      redirect: "manual",
    });
    expect(verify.status).toBe(302);
    expect(verify.headers.get("Location")).toBe(`${ORIGIN}/today`);

    const signIn = await post("/api/auth/sign-in/email", {
      email: "verify@example.com",
      password: "correct horse battery",
    });
    expect(await signIn.json()).toMatchObject({
      user: { emailVerified: true },
    });
  });

  it("resets a forgotten password from the emailed link", async () => {
    await post("/api/auth/sign-up/email", {
      email: "forgot@example.com",
      name: "Forgot",
      password: "old password 123",
    });
    const sent = captureEmail();

    const request = await post("/api/auth/request-password-reset", {
      email: "forgot@example.com",
      redirectTo: `${ORIGIN}/reset-password`,
    });
    expect(request.status).toBe(200);
    await waitFor(sent, 1);
    expect(sent[0]?.subject).toMatch(/Reset/u);

    // The emailed link checks the token and hands it to the web page.
    const link = await exports.default.fetch(
      linkIn(sent[0]?.text ?? "").toString(),
      { redirect: "manual" }
    );
    const page = new URL(link.headers.get("Location") ?? "");
    expect(`${page.origin}${page.pathname}`).toBe(`${ORIGIN}/reset-password`);
    const token = page.searchParams.get("token");
    expect(token).toBeTruthy();

    const reset = await post("/api/auth/reset-password", {
      newPassword: "new password 456",
      token,
    });
    expect(reset.status).toBe(200);

    const oldPassword = await post("/api/auth/sign-in/email", {
      email: "forgot@example.com",
      password: "old password 123",
    });
    expect(oldPassword.status).toBe(401);
    const newPassword = await post("/api/auth/sign-in/email", {
      email: "forgot@example.com",
      password: "new password 456",
    });
    expect(newPassword.status).toBe(200);
  });

  it("answers a reset request for an unknown address the same way", async () => {
    const sent = captureEmail();
    const request = await post("/api/auth/request-password-reset", {
      email: "nobody@example.com",
      redirectTo: `${ORIGIN}/reset-password`,
    });
    expect(request.status).toBe(200);
    expect(sent).toHaveLength(0);
  });
});
