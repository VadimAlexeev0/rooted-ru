import { exports } from "cloudflare:workers";

/** The one password on the test breach list (./breach-list). */
export const LEAKED_PASSWORD = "leaked-password-123";

/** A fresh email sign-up body: every test learner has a real account. */
export function newAccount(name = "Learner") {
  return {
    email: `learner-${crypto.randomUUID()}@example.com`,
    name,
    password: "correct-horse-battery",
  };
}

let addresses = 0;

/**
 * Signs a new learner up. Each comes from its own address, so the suite's
 * many sign-ups stay under the per-IP sign-up limit.
 */
export function signUp(name?: string): Promise<Response> {
  addresses += 1;
  return exports.default.fetch("http://localhost:3000/api/auth/sign-up/email", {
    body: JSON.stringify(newAccount(name)),
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3001",
      "cf-connecting-ip": `10.0.${Math.floor(addresses / 250)}.${addresses % 250}`,
    },
    method: "POST",
  });
}
