import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferencePlugin } from "@orpc/openapi/plugins";
import { ORPCError, onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { appRouter } from "@rooted-ru/api/routers/index";
import { NATIVE_APP_SCHEME, parseOrigins } from "@rooted-ru/auth";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";

import { revenueCatWebhook } from "./billing";
import { createContext } from "./context";
import { runCron } from "./cron";
import { ENV } from "./env.server";
import { allowed, clientIp, limitAuth, tooMany } from "./rate-limit";
import { unsubscribeNow, unsubscribePage } from "./reminders";
import { createAuth } from "./services";

export { AudioWorkflow } from "./audio-workflow";
export { EnrichWorkflow } from "./enrich-workflow";

/**
 * Logs failures to Workers Logs. Expected answers (bad input, 401, 404,
 * 412 and other 4xx) are part of the API, not errors, so they're skipped.
 */
const logError = (error: unknown) => {
  if (error instanceof ORPCError && error.status < 500) {
    return;
  }
  console.error(error);
};

/** Admin procedures that start (or replay) a paid AI or audio run. */
const PAID_RUN = /^\/rpc\/admin\/ai\/(?:.+\/)?(?:start|replay)$/u;

export const apiHandler = new OpenAPIHandler(appRouter, {
  interceptors: [onError(logError)],
  plugins: [
    new OpenAPIReferencePlugin({
      schemaConverters: [new ZodToJsonSchemaConverter()],
    }),
  ],
});

export const rpcHandler = new RPCHandler(appRouter, {
  interceptors: [onError(logError)],
});

const app = new Hono();

app.use(logger());
// The API serves JSON and audio, never pages to frame. Resources are
// same-site, so the web app (rootedrussian.com) can still play the clips.
app.use(
  secureHeaders({
    crossOriginResourcePolicy: "same-site",
    referrerPolicy: "strict-origin-when-cross-origin",
    xFrameOptions: "DENY",
  })
);
app.use(
  "/*",
  cors({
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "OPTIONS"],
    credentials: true,
    // An explicit allow-list from env, never `*`.
    origin: parseOrigins(ENV.CORS_ORIGIN),
  })
);

// Defence in depth against cross-site requests to the API. CORS keeps other
// sites from reading answers and SameSite=Lax keeps the session cookie off
// their POSTs; this refuses their POSTs outright. Browsers always send
// Origin on a POST; the native app sends none. Better Auth checks its own.
const apiOrigins = new Set([
  ...parseOrigins(ENV.CORS_ORIGIN),
  new URL(ENV.BETTER_AUTH_URL).origin,
  `${NATIVE_APP_SCHEME}://`,
]);
app.on("POST", ["/rpc/*", "/api-reference/*"], (c, next) => {
  const origin = c.req.header("Origin");
  if (origin && !apiOrigins.has(origin)) {
    return c.json({ error: "Forbidden origin" }, 403);
  }
  return next();
});

app.use(
  "/api/auth/*",
  limitAuth(() => ENV.AUTH_LIMIT)
);

app.on(["POST", "GET"], "/api/auth/*", (c) => {
  const auth = createAuth();
  return auth.handler(c.req.raw);
});

// The routes below answer without a session, so each IP gets the API's
// per-learner limit: guessing the webhook secret or flooding R2 reads stops.
for (const path of ["/api/billing/revenuecat", "/audio/*", "/email/*"]) {
  app.use(path, async (c, next) => {
    if (!(await allowed(ENV.API_LIMIT, `api:${clientIp(c)}`))) {
      return tooMany(c);
    }
    return next();
  });
}

app.post("/api/billing/revenuecat", revenueCatWebhook);

// Generated word audio (plan M9). Public: clips are content, not learner
// data, and their keys are immutable, so browsers and the edge cache them.
app.get("/audio/*", async (c) => {
  const key = c.req.path.slice("/audio/".length);
  if (!key || key.includes("..")) {
    return c.notFound();
  }
  const object = await ENV.AUDIO_BUCKET.get(key);
  if (!object) {
    return c.notFound();
  }
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(object.body, { headers });
});

// Reminder emails' unsubscribe link (see ./reminders). Signed, so no session.
app.get("/email/unsubscribe", unsubscribePage);
app.post("/email/unsubscribe", unsubscribeNow);

app.use("/*", async (c, next) => {
  const {
    api: context,
    cookies,
    expiredCache,
  } = await createContext({ context: c });
  const caller = context.session?.user.id ?? clientIp(c);
  if (
    c.req.path.startsWith("/rpc/") &&
    !(await allowed(ENV.API_LIMIT, `api:${caller}`))
  ) {
    return tooMany(c);
  }
  // Paid runs get their own, much lower limit.
  if (
    PAID_RUN.test(c.req.path) &&
    !(await allowed(ENV.AI_LIMIT, `ai:${caller}`))
  ) {
    return tooMany(c);
  }

  const rpcResult = await rpcHandler.handle(c.req.raw, {
    context,
    prefix: "/rpc",
  });
  if (rpcResult.matched) {
    const response = c.newResponse(rpcResult.response.body, rpcResult.response);
    for (const cookie of cookies) {
      response.headers.append("Set-Cookie", cookie);
    }
    // Signed in, yet refused: the session ended while its cached copy
    // lived on (packages/api, sessionLive). Drop the copy.
    if (context.session && response.status === 401) {
      response.headers.append("Set-Cookie", expiredCache);
    }
    return response;
  }

  const apiResult = await apiHandler.handle(c.req.raw, {
    context,
    prefix: "/api-reference",
  });
  if (apiResult.matched) {
    return c.newResponse(apiResult.response.body, apiResult.response);
  }

  return next();
});

app.get("/", (c) => c.text("OK"));

// Anything outside oRPC that throws (auth, billing webhook, audio) is
// logged with its route and answered with a plain 500.
app.onError((failure, c) => {
  console.error({ error: failure, method: c.req.method, path: c.req.path });
  return c.json({ error: "Internal server error" }, 500);
});

export default {
  fetch: app.fetch,
  scheduled(
    controller: ScheduledController,
    _env: unknown,
    context: ExecutionContext
  ) {
    context.waitUntil(runCron(new Date(controller.scheduledTime)));
  },
} satisfies ExportedHandler;
