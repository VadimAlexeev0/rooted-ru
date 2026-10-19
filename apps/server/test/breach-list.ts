import { LEAKED_PASSWORD } from "./accounts";

// Stands in for Have I Been Pwned (packages/auth, breached-password), so
// sign-ups never reach the network. Its list holds one password. A plain
// wrapper rather than a vi spy, which a test's restoreAllMocks would undo.
const realFetch = globalThis.fetch;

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

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== "api.pwnedpasswords.com") {
    return realFetch(input, init);
  }
  const leaked = await sha1Hex(LEAKED_PASSWORD);
  const prefix = url.pathname.split("/").at(-1);
  const listed =
    prefix === leaked.slice(0, 5) ? `${leaked.slice(5)}:42\r\n` : "";
  return new Response(`${listed}0018A45C4D1DEF81644B54AB7F969B88D65:0\r\n`);
};
