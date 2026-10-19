// The current authenticator code for a two-factor secret (RFC 6238), as an
// app would show it. Takes the base32 key or the whole otpauth:// URI.
//   node scripts/qa/totp.mjs "JBSW Y3DP EHPK 3PXP"
import { createHmac } from "node:crypto";
import { argv } from "node:process";
import { fileURLToPath } from "node:url";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Bytes(text) {
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text.replace(/[\s=]/gu, "").toUpperCase()) {
    buffer = buffer * 32 + BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push(Math.floor(buffer / 2 ** bits) % 256);
      buffer %= 2 ** bits;
    }
  }
  return Buffer.from(bytes);
}

export function totpCode(secretOrUri, now = Date.now()) {
  const secret = secretOrUri.startsWith("otpauth://")
    ? new URL(secretOrUri).searchParams.get("secret")
    : secretOrUri;
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const mac = createHmac("sha1", base32Bytes(secret)).update(counter).digest();
  const offset = mac.at(-1) % 16;
  const binary = (mac.readUInt32BE(offset) % 2 ** 31) % 1_000_000;
  return String(binary).padStart(6, "0");
}

if (argv[1] === fileURLToPath(import.meta.url)) {
  console.log(totpCode(argv[2] ?? ""));
}
