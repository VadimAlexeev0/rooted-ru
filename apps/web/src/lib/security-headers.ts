import { ENV } from "../env.public";

/** A fresh base64 nonce for one response's inline scripts. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCodePoint(...bytes));
}

const originOf = (url: string | undefined) => {
  if (!url) {
    return null;
  }
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/**
 * The page's Content Security Policy. Scripts run only from this origin or
 * with this response's nonce. The page talks to the API (oRPC, auth, word
 * audio) and to PostHog, whose SDK fetches its config from an assets host.
 */
export function contentSecurityPolicy(nonce: string): string {
  const api = originOf(ENV.VITE_SERVER_URL);
  const posthog = ENV.VITE_POSTHOG_KEY
    ? originOf(ENV.VITE_POSTHOG_HOST ?? "https://eu.i.posthog.com")
    : null;
  const posthogAssets = posthog?.replace(
    ".i.posthog.com",
    "-assets.i.posthog.com"
  );
  const remote = [api, posthog, posthogAssets].filter(Boolean).join(" ");
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${posthogAssets ?? ""}`,
    // React and the toast library set inline styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${remote}`,
    `media-src 'self' blob: ${api ?? ""}`,
    // Session replay compresses recordings in a blob worker.
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return directives.map((directive) => directive.trim()).join("; ");
}

/** Headers every page response gets, CSP aside. */
export const SECURITY_HEADERS: Record<string, string> = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};
