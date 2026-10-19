import { existsSync } from "node:fs";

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

// The databases moved from Eastern North America to Western Europe, next to
// the learners: from London every query cost about 90 ms, so an answer took
// 1.3 s. A new location means a new database. For a stage still to move,
// scripts/qa/d1-move-export.sh <stage> exports the old one's rows. The next
// deploy makes the new database, migrates it and imports them. Alchemy
// (2.0.0-beta.80) updates the Worker before the new database is ready, so
// that deploy fails at the server: deploy again to switch the Worker over,
// and Alchemy deletes the old database. Drop a stage from MOVING once it has
// moved (dev moved on 2026-10-19).
const MOVING = new Set(["prod"]);
// The stage is only known inside the stack, after the database is declared.
const stageArg = process.argv.indexOf("--stage");
const deployStage = stageArg === -1 ? undefined : process.argv[stageArg + 1];
const moveFile = `.moves/${deployStage}.sql`;
const moving = deployStage !== undefined && MOVING.has(deployStage);
if (moving && !existsSync(moveFile)) {
  throw new Error(
    `The ${deployStage} database moves on this deploy: run scripts/qa/d1-move-export.sh ${deployStage} first, or its data is lost.`
  );
}

export const db = Cloudflare.D1.Database("database", {
  importFiles: moving ? [moveFile] : undefined,
  migrations: "../../packages/db/src/migrations",
  primaryLocationHint: "weur",
});

// Generated word audio (plan M9), one bucket per stage, served by the
// server Worker on /audio/.
export const audioBucket = Cloudflare.R2.Bucket("audio");

// Weekly copies of learners' data (apps/server/src/backup.ts), kept when
// the stack is torn down.
export const backupBucket = Cloudflare.R2.Bucket("backups").pipe(
  Alchemy.RemovalPolicy.retain()
);

const optionalSecret = (name: string) => {
  const value = process.env[name];
  return value ? { [name]: Redacted.make(value) } : {};
};

const serverEnv = {
  // Starting a paid AI or audio run, per admin: a slip or a script can't
  // start a run of runs.
  AI_LIMIT: Cloudflare.RateLimit("AI_LIMIT", {
    namespaceId: 7103,
    simple: { limit: 6, period: 60 },
  }),
  // The admin AI pipeline's text model (plan M9): Claude Haiku 5.5, which
  // the prompt is written for. "deepseek-flash" uses DeepSeek instead.
  AI_MODEL: Config.String("AI_MODEL").pipe(
    Config.withDefault("claude-haiku-5-5")
  ),
  // Thinking effort for AI runs: "off", "low", "medium" or "high" (default).
  AI_REASONING: Config.String("AI_REASONING").pipe(Config.withDefault("high")),
  // Plan §6: Cloudflare's rate limiting, not an in-memory Map. Sign-in and
  // sign-up per IP; API calls per learner (or per IP when signed out).
  API_LIMIT: Cloudflare.RateLimit("API_LIMIT", {
    namespaceId: 7102,
    simple: { limit: 300, period: 60 },
  }),
  AUDIO_BUCKET: audioBucket,
  // The audio run (plan M9), hosted by the server Worker like the
  // enrichment run. Class in apps/server/src/audio-workflow.ts.
  AUDIO_WORKFLOW: Cloudflare.Workflow<{ runId: number }>("AudioWorkflow", {
    className: "AudioWorkflow",
  }),
  AUTH_LIMIT: Cloudflare.RateLimit("AUTH_LIMIT", {
    namespaceId: 7101,
    simple: { limit: 20, period: 60 },
  }),
  BACKUP_BUCKET: backupBucket,
  BETTER_AUTH_SECRET: Config.Redacted("BETTER_AUTH_SECRET"),
  // Resolves to the Worker's first custom domain, or its workers.dev URL.
  BETTER_AUTH_URL: Cloudflare.Worker.URL,
  // Comma-separated allow-list of browser origins for CORS and Better Auth.
  CORS_ORIGIN: Config.String("CORS_ORIGIN"),
  DB: db,
  // Account email (password reset, email verification) through Cloudflare
  // Email Sending. Sent from MAIL_FROM; see the sending subdomain below.
  EMAIL: Cloudflare.Email.SendEmail("Email"),
  // The enrichment run (plan M9): a Workflow hosted by the server Worker,
  // started from /admin. The class lives in apps/server/src/enrich-workflow.ts.
  ENRICH_WORKFLOW: Cloudflare.Workflow<{ runId: number }>("EnrichWorkflow", {
    className: "EnrichWorkflow",
  }),
  // The account email sender. Set per stage below; empty turns account
  // email (and so password reset) off.
  MAIL_FROM: Config.String("MAIL_FROM").pipe(Config.withDefault("")),
  // "true" turns on Rooted Premium gating (plan M10). Off until payments
  // launch, so every feature stays open.
  PREMIUM_ENFORCED: Config.String("PREMIUM_ENFORCED").pipe(
    Config.withDefault("false")
  ),
  // The text model's key: DeepSeek, or Anthropic for a "claude-…" AI_MODEL.
  // Optional: without the one AI_MODEL needs, /admin can't start AI runs.
  ...optionalSecret("ANTHROPIC_API_KEY"),
  ...(process.env.DEEPSEEK_API_KEY
    ? { DEEPSEEK_API_KEY: Redacted.make(process.env.DEEPSEEK_API_KEY) }
    : {}),
  // Account deletion also deletes the learner's PostHog person. Optional:
  // without both, analytics data ages out on PostHog's own retention.
  ...optionalSecret("POSTHOG_PERSONAL_API_KEY"),
  POSTHOG_PROJECT_ID: Config.String("POSTHOG_PROJECT_ID").pipe(
    Config.withDefault("")
  ),
  // Word audio voice. Audio runs stay off until TTS_PROVIDER is "google" or
  // "replicate" and that provider's key is set: no clip is ever made by
  // default (plan §8).
  TTS_MODEL: Config.String("TTS_MODEL").pipe(Config.withDefault("")),
  TTS_PROVIDER: Config.String("TTS_PROVIDER").pipe(Config.withDefault("")),
  TTS_STYLE: Config.String("TTS_STYLE").pipe(Config.withDefault("")),
  TTS_VOICE: Config.String("TTS_VOICE").pipe(Config.withDefault("Kore")),
  ...optionalSecret("GEMINI_API_KEY"),
  ...optionalSecret("REPLICATE_API_TOKEN"),
  // Stripe on web (plan M10), through Better Auth's plugin. Optional: the
  // plugin, its webhook and checkout stay off until a stage has both.
  // packages/infra/scripts/stripe-setup.ts makes the webhook and its secret.
  ...optionalSecret("STRIPE_SECRET_KEY"),
  ...optionalSecret("STRIPE_WEBHOOK_SECRET"),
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

    // Shared stages send account email from their web host
    // (noreply@rootedrussian.com on prod). Cloudflare adds the DKIM and
    // return-path records to the zone itself.
    const mailDomain = domains?.web;
    if (mailDomain) {
      const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;
      const zoneId = yield* Cloudflare.Zone.resolveZoneId({
        accountId,
        hostname: mailDomain,
        zone: undefined,
      }).pipe(Effect.orDie);
      yield* Cloudflare.Email.SendingSubdomain("mail", {
        name: mailDomain,
        zoneId,
      });
    }

    const serverWorker = yield* Cloudflare.Worker("server", {
      compatibility: {
        flags: ["nodejs_compat"],
      },
      // The jobs in apps/server/src/cron.ts.
      crons: ["0 * * * *"],
      dev: {
        port: 3000,
      },
      domain: domains?.api,
      env: {
        ...serverEnv,
        MAIL_FROM: mailDomain ? `noreply@${mailDomain}` : "",
      },
      main: "../../apps/server/src/index.ts",
      // Workers Logs, kept so errors can be searched in the dashboard
      // (Workers, rooted-ru-server, Logs) after the fact.
      observability: {
        enabled: true,
        logs: { enabled: true, invocationLogs: true, persist: true },
      },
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
      observability: {
        enabled: true,
        logs: { enabled: true, invocationLogs: true, persist: true },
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
