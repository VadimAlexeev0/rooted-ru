import * as Alchemy from "alchemy";
import * as Cloudflare from "alchemy/Cloudflare";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import "varlock/auto-load";

// Shared stages get real hostnames under one registrable domain, so the Better
// Auth cookie set by the API is same-site with the web app (SameSite=Lax).
// Personal stages fall back to workers.dev URLs. workers.dev is a public
// suffix, so cookie auth between web and API only works on the stages below.
const STAGE_DOMAINS: Record<string, { web: string; api: string }> = {
  dev: { api: "dev-api.rootedrussian.com", web: "dev.rootedrussian.com" },
  prod: { api: "api.rootedrussian.com", web: "rootedrussian.com" },
};

// Pinned seed snapshots (see seed/sources.json and seed/README.md). One bucket
// for every stage, so it has a fixed name that each stage adopts, and it is
// retained: destroying a stage must never delete the snapshots that older
// commits seed from. Objects are written by seed/scripts/fetch.py, not here.
export const SEED_BUCKET = "rooted-ru-seed";

export const db = Cloudflare.D1.Database("database", {
  migrations: "../../packages/db/src/migrations",
});

const serverEnv = {
  // The admin AI pipeline's text model (plan M9). Defaults to DeepSeek V4.1
  // Flash; any OpenAI-compatible model id on the DeepSeek API works.
  AI_MODEL: Config.String("AI_MODEL").pipe(
    Config.withDefault("deepseek-flash")
  ),
  // Thinking effort for AI runs: "off", "low" (default) or "high".
  AI_REASONING: Config.String("AI_REASONING").pipe(Config.withDefault("low")),
  // Plan §6: Cloudflare's rate limiting, not an in-memory Map. Sign-in and
  // sign-up per IP; API calls per learner (or per IP when signed out).
  API_LIMIT: Cloudflare.RateLimit("API_LIMIT", {
    namespaceId: 7102,
    simple: { limit: 300, period: 60 },
  }),
  AUTH_LIMIT: Cloudflare.RateLimit("AUTH_LIMIT", {
    namespaceId: 7101,
    simple: { limit: 20, period: 60 },
  }),
  BETTER_AUTH_SECRET: Config.Redacted("BETTER_AUTH_SECRET"),
  // Resolves to the Worker's first custom domain, or its workers.dev URL.
  BETTER_AUTH_URL: Cloudflare.Worker.URL,
  // Comma-separated allow-list of browser origins for CORS and Better Auth.
  CORS_ORIGIN: Config.String("CORS_ORIGIN"),
  DB: db,
  // The enrichment run (plan M9): a Workflow hosted by the server Worker,
  // started from /admin. The class lives in apps/server/src/enrich-workflow.ts.
  ENRICH_WORKFLOW: Cloudflare.Workflow<{ runId: number }>("EnrichWorkflow", {
    className: "EnrichWorkflow",
  }),
  // "true" turns on Rooted Premium gating (plan M10). Off until payments
  // launch, so every feature stays open.
  PREMIUM_ENFORCED: Config.String("PREMIUM_ENFORCED").pipe(
    Config.withDefault("false")
  ),
  // The DeepSeek API key. Optional: without it /admin can't start AI runs.
  ...(process.env.DEEPSEEK_API_KEY
    ? { DEEPSEEK_API_KEY: Redacted.make(process.env.DEEPSEEK_API_KEY) }
    : {}),
  // The RevenueCat webhook's bearer secret. Optional: the webhook route
  // answers 404 until a stage has one.
  ...(process.env.REVENUECAT_WEBHOOK_SECRET
    ? {
        REVENUECAT_WEBHOOK_SECRET: Redacted.make(
          process.env.REVENUECAT_WEBHOOK_SECRET
        ),
      }
    : {}),
};

export type ServerEnv = Cloudflare.InferEnv<typeof serverEnv>;

export default Alchemy.Stack(
  "rooted-ru",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* deploy() {
    const stage = yield* Alchemy.Stage;
    const domains = STAGE_DOMAINS[stage];

    const seedBucket = yield* Cloudflare.R2.Bucket("seed-snapshots", {
      name: SEED_BUCKET,
    }).pipe(Alchemy.RemovalPolicy.retain());

    const serverWorker = yield* Cloudflare.Worker("server", {
      compatibility: {
        flags: ["nodejs_compat"],
      },
      dev: {
        port: 3000,
      },
      domain: domains?.api,
      env: serverEnv,
      main: "../../apps/server/src/index.ts",
    });

    const webWorker = yield* Cloudflare.Website.Vite("web", {
      compatibility: {
        flags: ["nodejs_compat"],
      },
      dev: {
        port: 3001,
      },
      domain: domains?.web,
      env: {
        // PostHog's project key is public (it ships in the bundle); empty
        // turns analytics off.
        VITE_POSTHOG_KEY: process.env.VITE_POSTHOG_KEY ?? "",
        VITE_SERVER_URL: domains
          ? `https://${domains.api}`
          : serverWorker.url.as<string>(),
      },
      rootDir: "../../apps/web",
    });

    return {
      seedBucket: seedBucket.bucketName,
      server: serverWorker.url,
      web: webWorker.url,
    };
  })
);
