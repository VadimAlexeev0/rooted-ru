import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from "@tanstack/react-start";

import {
  SECURITY_HEADERS,
  contentSecurityPolicy,
  createNonce,
} from "./lib/security-headers";

// Defining src/start.ts replaces Start's default middleware, so the CSRF
// check on server functions has to be listed again.
const csrf = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

/**
 * A nonce per response, handed to the router (src/router.tsx) so its inline
 * hydration scripts carry it, plus the CSP and other security headers.
 */
const securityHeaders = createMiddleware().server(async ({ next }) => {
  const nonce = createNonce();
  // oxlint-disable-next-line node/callback-return -- the result is changed below
  const result = await next({ context: { nonce } });
  const headers = new Headers(result.response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  // Vite's dev server injects inline scripts without a nonce.
  if (!import.meta.env.DEV) {
    headers.set("Content-Security-Policy", contentSecurityPolicy(nonce));
  }
  return {
    ...result,
    response: new Response(result.response.body, {
      headers,
      status: result.response.status,
      statusText: result.response.statusText,
    }),
  };
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, securityHeaders],
}));
