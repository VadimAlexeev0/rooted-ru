# Setup and operations

How to stand up a stage, deploy it, fill it with content and keep it running. Everything runs from a developer machine; GitHub Actions only runs checks. Secrets live in gitignored files and Alchemy secrets, never in the repo.

## 1. Cloudflare login

Two browser logins cover everything:

| Login | Used by | Set up |
|---|---|---|
| Alchemy profile (`~/.alchemy`) | `pnpm deploy:dev`, `pnpm deploy:prod` | `cd packages/infra && pnpm exec alchemy profile edit` |
| Wrangler | Seed loads, `make-admin`, `scripts/qa/d1.sh` | `pnpm dlx wrangler login` |

**An API token** is only needed on a headless machine. Put it in `CLOUDFLARE_API_TOKEN` in the stage file, where it takes priority over both logins. Create a custom token (dash.cloudflare.com, My Profile, API Tokens) with these scopes, and limit its zone resources to the app's domain:

| Scope | Permission |
|---|---|
| Account → Workers Scripts | Edit |
| Account → D1 | Edit |
| Account → Workers R2 Storage | Edit |
| Account → Account Settings | Read |
| Zone → Workers Routes | Edit |
| Zone → DNS | Edit |
| Zone → Zone | Read |
| Zone → Email Sending | Edit |

## 2. Stage key files

Each stage has one gitignored file next to the stack: `packages/infra/.env.dev.local` and `packages/infra/.env.prod.local`. Start from the template:

```bash
cp packages/infra/.env.stage.example packages/infra/.env.prod.local
```

| Variable | Value |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Dashboard → Workers & Pages → Account ID |
| `CLOUDFLARE_API_TOKEN` | Empty to use the wrangler login |
| `BETTER_AUTH_SECRET` | A new one per stage: `openssl rand -base64 48`. Changing it later signs everyone out |
| `CORS_ORIGIN` | The web origin, e.g. `https://rootedrussian.com` |
| `PREMIUM_ENFORCED` | Empty until payments are live, then `true` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Web payments (§6) |
| `REVENUECAT_WEBHOOK_SECRET` | Native payments (§6) |
| `VITE_POSTHOG_KEY` | Analytics (§5). Empty keeps analytics off |
| `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID` | So that deleting an account also deletes its PostHog data (§5) |
| `ANTHROPIC_API_KEY` | AI runs in `/admin/ai` with the default model. Empty keeps them off |
| `AI_MODEL` | Empty for Claude Haiku 5.5 (`claude-haiku-5-5`); `deepseek-flash` uses DeepSeek |
| `DEEPSEEK_API_KEY` | Only when `AI_MODEL` is `deepseek-flash` |
| `AI_REASONING` | Thinking effort: empty for `high`. `off`, `low` and `medium` are cheaper and less accurate |
| `TTS_PROVIDER` | Empty keeps audio off. `google` (`GEMINI_API_KEY`) or `replicate` (`REPLICATE_API_TOKEN`) turns on audio runs |
| `TTS_MODEL`, `TTS_VOICE`, `TTS_STYLE` | The voice: model id, prebuilt voice (default Kore) and an optional style direction |

## 3. Deploy

```bash
pnpm deploy:dev
```

```bash
pnpm deploy:prod
```

Each command reads its stage's key file, checks that the required keys are set, and runs `alchemy deploy`. Migrations apply as part of the deploy, and prod asks for confirmation first.

**Before deploying, check that no AI run is in progress.** A deploy restarts the Workflows' Worker:

```bash
STAGE=prod scripts/qa/d1.sh "select status, count(*) from ai_run group by status"
```

The first deploy of a stage creates:
- its D1 database
- the two Workers and their custom domains
- the R2 buckets for audio and backups
- Cloudflare Email Sending on the domain

Account email (password reset, email confirmation, and the opt-in reminders the hourly cron sends) goes out from `noreply@<domain>`. Reminders go only to confirmed addresses, and carry a signed one-click `List-Unsubscribe` link.

The new database starts empty; §4 fills it.

## 4. Content and admin

**Seed a database.** Loading doesn't need the raw sources. A build of `content.json` is cached in R2 per seed commit, and this loads it:

```bash
seed/scripts/load-stage.sh prod
```

- It downloads one compressed `content.json`, builds the SQL, loads it, and deletes both files. The source snapshots (the English Wiktionary dump alone is about 3 GB) are never downloaded. If this commit's build isn't cached, it stops and says so; [seed.md](seed.md) covers building it.
- The load is idempotent: if it's interrupted, run it again.
- Content arrives as **pending**, and learners only see approved words. Approve in `/admin`, or approve everything on load with `--approve`. Words the seed flagged as held stay pending either way.

**Make yourself admin.** Sign up on the stage first, then:

```bash
set -a && . packages/infra/.env.prod.local && set +a && pnpm --filter @rooted-ru/seed make-admin --database rooted-ru-database-prod- --email you@example.com
```

Then open `/admin`. Admin needs two-factor sign-in, so the first visit asks for your password, shows a QR code for an authenticator app and ten backup codes, and turns it on once you enter a code. Keep the backup codes safe: each signs you in once without the app. Until two-factor is on, every admin procedure answers 403.

## 5. Analytics (PostHog)

1. Create a project at eu.posthog.com and copy its project API key (`phc_…`). The key is public by design: it ships in the app.
2. **Web:** set `VITE_POSTHOG_KEY` in the stage file and deploy.
3. **Native:**
   - For Expo Go, set `EXPO_PUBLIC_POSTHOG_KEY` in `apps/native/.env.local`.
   - For store builds, add it to both profiles in `apps/native/eas.json`.
4. In the PostHog project settings, turn on session replay, heatmaps, exception autocapture and web vitals, and add the web domains as authorized domains.
5. **Deleting analytics with an account:** create a personal API key with only the **person: write** scope, limited to this project. Set it as `POSTHOG_PERSONAL_API_KEY`, with the project's numeric id as `POSTHOG_PROJECT_ID`. Without it, account deletion still removes everything in D1, and PostHog's retention ages the events out.

**Without consent:**
- The web app counts events with ids kept in memory: no cookie and nothing in localStorage.
- Consent is off by default, so there's no banner.

**With consent** (Help improve Rooted Russian, in Settings), a learner also gets:
- a persistent id
- session replay, with every input masked
- click autocapture, heatmaps, dead clicks and web vitals

## 6. Payments

Both stores and Stripe write one server-side entitlement, which the API checks. Reviews and new words stay free; Premium adds practice, every Explore set, and typed and listening cards.

**Stripe (web).** Stripe Managed Payments is the merchant of record, so it handles VAT, sales tax, fraud and disputes.

1. In the Stripe dashboard, turn on Managed Payments (Settings → Managed Payments), in live mode for prod.
2. Put the secret key in `STRIPE_SECRET_KEY` (`sk_live_…` for prod, `sk_test_…` for dev).
3. Run the setup:

   ```bash
   pnpm --filter @rooted-ru/infra stripe-setup prod
   ```

   It makes:
   - the product, and the £4.99 monthly and £39.99 yearly prices (VAT included, with lookup keys)
   - the billing portal settings
   - the webhook to `https://api.<domain>/api/auth/stripe/webhook`

   It writes the webhook's signing secret into `STRIPE_WEBHOOK_SECRET` and prints no keys. Running it again changes nothing that is already right.
4. Deploy. Checkout, the portal and the webhook stay off until a stage has both Stripe variables.
5. Set `PREMIUM_ENFORCED=true` and deploy again. Until then every feature is open.

**RevenueCat (native):**

1. Create the products in App Store Connect and Play Console: yearly £39.99 and monthly £4.99, each with a 7-day trial.
2. In RevenueCat:
   - Create a project with the iOS and Android apps (`com.rootedrussian.app`).
   - Attach both products to one entitlement called `premium`.
3. Make a webhook secret with `openssl rand -base64 32`, and add a webhook:
   - URL: `https://api.<domain>/api/billing/revenuecat`
   - Authorization header: `Bearer <secret>`
4. Put the same secret in `REVENUECAT_WEBHOOK_SECRET` and deploy. The route answers 404 until the secret exists.

## 7. Native release

**In the repo:**
- `apps/native/app.json`:
  - Bundle id and package `com.rootedrussian.app`.
  - Icons, adaptive icon and splash.
  - `ITSAppUsesNonExemptEncryption: false`: the app only uses HTTPS.
- `apps/native/eas.json` has two profiles:
  - `preview`: an internal build (an APK on Android) against the dev API.
  - `production`: store builds against the prod API, with build numbers managed remotely.
- Account deletion is in Settings, as store review requires. It deletes the learner's study data and analytics, and cancels a web subscription.

**To release:**
1. Link the project to EAS from `apps/native`, then commit the `app.json` change it makes:

   ```bash
   npx eas-cli login
   ```

   ```bash
   npx eas-cli init
   ```

2. Get an Apple Developer Program membership and a Google Play Console account.
3. Let EAS manage signing with `npx eas-cli credentials`. For `eas submit`, add an App Store Connect API key and a Play service-account key.
4. Build in the cloud:

   ```bash
   npx eas-cli build --profile production
   ```

5. Store listings need screenshots, the privacy policy URL (`/privacy`), a support email, and data-safety answers: account email, study history, and optional analytics.

## 8. Expo Go

During development the native app runs in Expo Go against dev. Expo Go from the stores runs only the latest Expo SDK, so the app moves to each new SDK when Expo Go does.

- Expo needs Node 22.13+, 24.3+ or 26+, never an odd-numbered release:

  ```bash
  nvm use 24
  ```

- `apps/native/.env.local` points the app at a stage. Set both URLs: sign-up sends a confirmation link back to the site, and the server rejects a link to another stage.

  ```bash
  EXPO_PUBLIC_SERVER_URL=https://dev-api.rootedrussian.com
  EXPO_PUBLIC_SITE_URL=https://dev.rootedrussian.com
  ```

- Start Metro, then scan its QR code with a phone on the same network:

  ```bash
  pnpm dev:native
  ```

- Expo Go on Android can't show the daily reminder; iPhone and store builds can.

## 9. Running costs and limits

- **Workers Paid plan.** The hourly cron fits active learners' FSRS weights: about a second of CPU per learner, ten per run. The Free plan allows 10 ms of CPU per cron run, so the fit needs Workers Paid. On Free, the run stops at the fit; the prune and the Sunday backup (which run first) still happen, and learners keep the default schedule.
- **AI runs** show a word and dollar estimate before they start. Enriching all 5,000 words with Claude Haiku 5.5 cost about $6.50. A full audio run (headword plus card sentence) is about $5 with Gemini TTS.

## 10. Backups and restore

Two layers, both on from the first deploy:

- **D1 Time Travel** restores the whole database to any minute of the last 30 days. Use it for a bad migration, a bad seed load or a bulk mistake in `/admin`. Find the bookmark, then restore. This replaces the database, so everything after that minute is lost:

  ```bash
  npx wrangler d1 time-travel info rooted-ru-database-prod- --timestamp 2027-05-09T02:59:00Z
  ```

  ```bash
  npx wrangler d1 time-travel restore rooted-ru-database-prod- --bookmark <bookmark>
  ```

- **Weekly copies in R2.**
  - **What:** every Sunday the cron writes learners' own data to the stage's `backups` bucket:
    - accounts and their two-factor secrets
    - study state and rounds
    - review and practice logs
    - reports and billing
    - words or sentences an editor changed

    Seeded content isn't copied: the seed rebuilds it.
  - **Format:** `d1/<date>/<table>.ndjson.gz`, with a `manifest.json` of row counts.
  - **Retention:** eight weeks. The bucket is kept if the stack is ever torn down.
  - **Restoring one learner or one table:** download that week's file from the dashboard, unzip it, and insert the rows you need with `wrangler d1 execute`. Each line is one row, keyed by column name, plus `_rowid`.
