/** Have I Been Pwned's k-anonymity range search over breached passwords. */
const RANGE_URL = "https://api.pwnedpasswords.com/range/";
/** How long a sign-up waits on the breach list before letting it through. */
const TIMEOUT_MS = 1500;

/** True when the password is known from a data breach. */
export type PasswordCheck = (password: string) => Promise<boolean>;

async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-1",
    new TextEncoder().encode(text)
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/**
 * Whether a range answer (`SUFFIX:COUNT` lines) lists this hash suffix.
 * Padding lines have a count of 0 and never match.
 */
export function rangeLists(body: string, suffix: string): boolean {
  for (const line of body.split("\n")) {
    const [candidate, count] = line.trim().split(":");
    if (candidate === suffix && Number(count) > 0) {
      return true;
    }
  }
  return false;
}

/**
 * Checks a password against Have I Been Pwned. Only the first five
 * characters of its SHA-1 leave the server. Fails open: if the service is
 * slow or down, the password is let through rather than blocking sign-up.
 */
export function pwnedPasswords(
  fetcher: typeof fetch = (input, init) => fetch(input, init),
  timeoutMs = TIMEOUT_MS
): PasswordCheck {
  return async (password) => {
    const hash = await sha1Hex(password);
    try {
      const response = await fetcher(`${RANGE_URL}${hash.slice(0, 5)}`, {
        headers: { "Add-Padding": "true", "User-Agent": "Rooted Russian" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        console.warn("breached-password check skipped", response.status);
        return false;
      }
      return rangeLists(await response.text(), hash.slice(5));
    } catch (error) {
      console.warn("breached-password check skipped", error);
      return false;
    }
  };
}
