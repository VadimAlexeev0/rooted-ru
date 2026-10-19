const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Bytes(text: string): Uint8Array<ArrayBuffer> {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text.replace(/=+$/u, "").toUpperCase()) {
    buffer = buffer * 32 + BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push(Math.floor(buffer / 2 ** bits) % 256);
      buffer %= 2 ** bits;
    }
  }
  return new Uint8Array(bytes);
}

/** The code an authenticator app shows for an otpauth:// URI (RFC 6238). */
export async function totpCode(uri: string, now = Date.now()): Promise<string> {
  const params = new URL(uri).searchParams;
  const digits = Number(params.get("digits") ?? 6);
  const period = Number(params.get("period") ?? 30);
  const key = await crypto.subtle.importKey(
    "raw",
    base32Bytes(params.get("secret") ?? ""),
    { hash: "SHA-1", name: "HMAC" },
    false,
    ["sign"]
  );
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(Math.floor(now / 1000 / period)));
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, counter.buffer)
  );
  const offset = (mac.at(-1) ?? 0) % 16;
  const binary =
    ((mac[offset] ?? 0) % 128) * 2 ** 24 +
    (mac[offset + 1] ?? 0) * 2 ** 16 +
    (mac[offset + 2] ?? 0) * 2 ** 8 +
    (mac[offset + 3] ?? 0);
  return String(binary % 10 ** digits).padStart(digits, "0");
}
