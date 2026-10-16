import { ENV } from "../env.public";
import { contentSecurityPolicy } from "./csp";

export { SECURITY_HEADERS } from "./csp";

/** A fresh base64 nonce for one response's inline scripts. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCodePoint(...bytes));
}

/** The CSP for a page the Worker renders, allowing this nonce's scripts. */
export const pageCsp = (nonce: string) =>
  contentSecurityPolicy([`'nonce-${nonce}'`], ENV);
