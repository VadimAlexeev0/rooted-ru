import type { Context, Next } from "hono";

/** The part of Cloudflare's rate limit binding used here. */
interface Limiter {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

/** The caller's IP as Cloudflare saw it; one shared key when it's missing. */
export const clientIp = (c: Context) =>
  c.req.header("cf-connecting-ip") ?? "unknown";

/** A 429 the clients can show: JSON in the oRPC error shape, plus Retry-After. */
export const tooMany = (c: Context) =>
  c.json(
    {
      json: {
        code: "TOO_MANY_REQUESTS",
        defined: false,
        message: "Too many requests. Wait a minute and try again.",
        status: 429,
      },
    },
    429,
    { "Retry-After": "60" }
  );

/**
 * Whether this key is within its limit. A missing binding (a local stage
 * without one) never blocks.
 */
export async function allowed(limiter: Limiter | undefined, key: string) {
  if (!limiter) {
    return true;
  }
  const { success } = await limiter.limit({ key });
  return success;
}

/** Limits writes to Better Auth (sign-in, sign-up, guest sign-in) per IP. */
export function limitAuth(limiter: () => Limiter | undefined) {
  return async (c: Context, next: Next) => {
    if (
      c.req.method === "POST" &&
      !(await allowed(limiter(), `auth:${clientIp(c)}`))
    ) {
      return tooMany(c);
    }
    return next();
  };
}
