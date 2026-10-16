// The Content Security Policy, shared by the Worker (per-request nonce, see
// src/start.ts) and the build (hashes for prerendered pages, see
// static-headers.ts). No env import, so the Vite config can load it.

export interface CspEnv {
  VITE_SERVER_URL?: string;
  VITE_POSTHOG_KEY?: string;
  VITE_POSTHOG_HOST?: string;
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
 * Scripts run only from this origin or when they match `scriptSources` (a
 * nonce or hashes). The page talks to the API (oRPC, auth, word audio) and
 * to PostHog, whose SDK fetches its config and recorder from an assets host.
 */
export function contentSecurityPolicy(
  scriptSources: string[],
  env: CspEnv
): string {
  const api = originOf(env.VITE_SERVER_URL);
  const posthog = env.VITE_POSTHOG_KEY
    ? originOf(env.VITE_POSTHOG_HOST || "https://eu.i.posthog.com")
    : null;
  const posthogAssets = posthog?.replace(
    ".i.posthog.com",
    "-assets.i.posthog.com"
  );
  const remote = [api, posthog, posthogAssets].filter(Boolean).join(" ");
  const directives = [
    "default-src 'self'",
    `script-src 'self' ${scriptSources.join(" ")} ${posthogAssets ?? ""}`,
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
  return directives
    .map((directive) => directive.replaceAll(/\s+/gu, " ").trim())
    .join("; ");
}

/** Headers every page gets, CSP aside. */
export const SECURITY_HEADERS: Record<string, string> = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};
