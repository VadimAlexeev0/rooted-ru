import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const MIGRATIONS_DIR = path.join(
  import.meta.dirname,
  "../../packages/db/src/migrations"
);

// drizzle-kit writes one `<timestamp>_<name>/migration.sql` folder per
// migration, which `readD1Migrations` (flat .sql files) does not read.
async function readDrizzleMigrations(): Promise<D1Migration[]> {
  const entries = await readdir(MIGRATIONS_DIR, { withFileTypes: true });
  const folders = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted();
  return Promise.all(
    folders.map(async (name) => {
      const sql = await readFile(
        path.join(MIGRATIONS_DIR, name, "migration.sql"),
        "utf-8"
      );
      const queries = sql
        .split("--> statement-breakpoint")
        .map((query) => query.trim())
        .filter((query) => query.length > 0);
      return { name, queries };
    })
  );
}

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      main: "./src/index.ts",
      miniflare: {
        bindings: {
          BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters",
          BETTER_AUTH_URL: "http://localhost:3000",
          CORS_ORIGIN: "http://localhost:3001",
          MAIL_FROM: "noreply@mail.example.com",
          PREMIUM_ENFORCED: "false",
          REVENUECAT_WEBHOOK_SECRET: "test-revenuecat-secret",
          // Never used to reach Stripe: the tests only send signed webhooks
          // and checkouts the server refuses before calling it.
          STRIPE_SECRET_KEY: "sk_test_not_a_real_key",
          STRIPE_WEBHOOK_SECRET: "whsec_test_secret",
          TEST_MIGRATIONS: await readDrizzleMigrations(),
        },
        compatibilityDate: "2026-08-01",
        compatibilityFlags: ["nodejs_compat"],
        d1Databases: ["DB"],
        email: { send_email: [{ name: "EMAIL" }] },
        r2Buckets: ["AUDIO_BUCKET", "BACKUP_BUCKET"],
        // Generous, so the suite's many sign-ins from one address pass.
        ratelimits: {
          AI_LIMIT: {
            namespace_id: "7103",
            simple: { limit: 100_000, period: 60 },
          },
          API_LIMIT: {
            namespace_id: "7102",
            simple: { limit: 100_000, period: 60 },
          },
          AUTH_LIMIT: {
            namespace_id: "7101",
            simple: { limit: 100_000, period: 60 },
          },
        },
      },
    })),
  ],
  test: {
    setupFiles: ["./test/apply-migrations.ts", "./test/breach-list.ts"],
    // Each test drives workerd and D1 through many requests; on a busy
    // machine (the pre-push hook beside other work) 5 s is too tight.
    testTimeout: 20_000,
  },
});
