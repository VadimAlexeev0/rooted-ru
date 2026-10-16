import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const signIn = (ip: string): Promise<Response> =>
  exports.default.fetch("http://localhost:3000/api/auth/sign-in/email", {
    body: JSON.stringify({
      email: "nobody@example.com",
      password: "wrong password 123",
    }),
    headers: {
      "CF-Connecting-IP": ip,
      "Content-Type": "application/json",
      Origin: "http://localhost:3001",
    },
    method: "POST",
  });

describe("auth rate limits", () => {
  it("refuses the 11th sign-in attempt from one address in 15 minutes", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop -- the order is the test
      const response = await signIn("203.0.113.7");
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true);
    expect(statuses[10]).toBe(429);

    // Another address is counted on its own.
    const other = await signIn("203.0.113.8");
    expect(other.status).toBe(401);
  });

  it("counts concurrent attempts exactly", async () => {
    const responses = await Promise.all(
      Array.from({ length: 15 }, () => signIn("203.0.113.9"))
    );
    const refused = responses.filter((response) => response.status === 429);
    expect(refused).toHaveLength(5);
  });
});
