# Setup: keys, deploys and what's needed from Vadim

Everything here runs from your machine, so nothing waits on GitHub Actions. Secrets live in gitignored files and never in the repo.

## Order of work

| # | Step | Needed for | Time |
|---|---|---|---|
| 1 | [Cloudflare login](#1-cloudflare-login) | Everything. Already done on this machine | 1 min |
| 2 | [Stage key files](#2-stage-key-files) | Every deploy | 5 min |
| 3 | [Deploy](#3-deploy) | Shipping | 1 min per deploy |
| 4 | [Seed a database](#4-seed-a-database) | Prod launch | 5 to 15 min |
| 5 | [Make yourself admin](#5-make-yourself-admin) | `/admin` on prod | 1 min |
| 6 | [PostHog](#6-posthog-analytics) | Analytics (optional) | 5 min |
| 7 | [Payments](#7-payments) | Premium | Hours (store review) |
| 8 | [Native release](#8-native-release) | App stores | Days (store review) |
| 9 | [Decisions only you can make](#9-decisions-only-you-can-make) | Unblocking the last items | |

## 1. Cloudflare login

No token needed. Two logins on this machine already cover everything, and both are browser OAuth:

| Login | Used by | Set up on a new machine |
|---|---|---|
| Alchemy profile (`~/.alchemy`) | `pnpm deploy:dev`, `pnpm deploy:prod` | `cd packages/infra && pnpm exec alchemy profile edit` |
| Wrangler (`wrangler login`) | Seed load, `make-admin`, the R2 cache | `pnpm dlx wrangler login` |

If either login lapses, the command that needs it says so; run the matching setup command again.

**API token (optional).** You only need one for GitHub Actions or another headless machine. Put it in `CLOUDFLARE_API_TOKEN` in the stage file, and it takes priority over both logins. To create one, go to **dash.cloudflare.com → My Profile → API Tokens → Custom token**:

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

Limit **Zone resources** to `rootedrussian.com`, because the account is shared with other projects.

## 2. Stage key files

There's one gitignored file per stage, next to the stack: `packages/infra/.env.dev.local` and `packages/infra/.env.prod.local`. The template is `packages/infra/.env.stage.example`.

`.env.dev.local` already exists and is complete.

For prod, start from the template:

```bash
cp packages/infra/.env.stage.example packages/infra/.env.prod.local
```

Then fill it in:

| Variable | Value |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Same as dev (dashboard → Workers & Pages → Account ID) |
| `CLOUDFLARE_API_TOKEN` | Leave empty: your wrangler login is used |
| `BETTER_AUTH_SECRET` | A new one, never the dev secret: `openssl rand -base64 48` |
| `CORS_ORIGIN` | `https://rootedrussian.com` |
| `PREMIUM_ENFORCED` | Leave empty until payments are live, then `true` |
| `REVENUECAT_WEBHOOK_SECRET` | Leave empty until step 7 |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Leave empty until step 7 |
| `VITE_POSTHOG_KEY` | Leave empty, or set it in step 6 |
| `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID` | Leave empty, or set them in step 6 so a deleted account's analytics go too |
| `ANTHROPIC_API_KEY` | Your Anthropic key, for AI runs in `/admin/ai` with the default model. Leave empty to keep them off |
| `AI_MODEL` | Leave empty for Claude Haiku 5.5 (`claude-haiku-5-5`). `deepseek-flash` uses DeepSeek instead |
| `DEEPSEEK_API_KEY` | Only when `AI_MODEL` is `deepseek-flash` |
| `AI_REASONING` | Thinking effort: leave empty for `high`. `off`, `low` and `medium` are cheaper but less accurate |
| `TTS_PROVIDER` | Leave empty to keep audio off. `google` (AI Studio, `GEMINI_API_KEY`) or `replicate` (`REPLICATE_API_TOKEN`) turns on audio runs in `/admin/ai` |
| `TTS_MODEL`, `TTS_VOICE`, `TTS_STYLE` | The voice: model id (empty for the provider's default), prebuilt voice (default Kore) and an optional style direction |
| `GEMINI_API_KEY`, `REPLICATE_API_TOKEN` | Audio provider keys |

Changing `BETTER_AUTH_SECRET` later signs everyone out, so set it once and keep it. Store a copy in your password manager.

## 3. Deploy

```bash
pnpm deploy:dev
```

```bash
pnpm deploy:prod
```

Each command reads its stage's key file, checks that the required keys are set, and runs `alchemy deploy`. Migrations are applied as part of the deploy. The prod command asks you to confirm first.

The first prod deploy creates the prod D1 database, the two Workers, the `rootedrussian.com` and `api.rootedrussian.com` domains, and Cloudflare Email Sending on `rootedrussian.com`. Account email (password reset, email confirmation, and the opt-in reminder emails the hourly cron sends) goes out from `noreply@rootedrussian.com`, and from `noreply@dev.rootedrussian.com` on dev. Reminders go only to confirmed addresses and carry a signed `List-Unsubscribe` link to `/email/unsubscribe` on the API, which Gmail and Apple Mail show as a one-click unsubscribe. Cloudflare adds its DKIM and bounce records to the zone; the iCloud MX and SPF records stay as they are, so mail to your own addresses keeps working. The prod database starts empty; step 4 fills it.

## 4. Seed a database

Dev is already seeded. Prod needs one load before launch, and another only when the seed changes.

Seeding doesn't need the raw sources. CI builds `content.json` once and caches it in R2. Two ways to load it:

**A. No disk use: GitHub Actions, once the budget is back.** The `Seed` workflow builds and caches the content, and `Deploy dev` loads dev. Prod has no workflow yet. If you'd rather use this route, I can add a manual "Seed prod" workflow.

**B. From your machine, using the cache only.**

```bash
seed/scripts/load-stage.sh prod
```

- It downloads one compressed `content.json` from R2, builds the SQL, loads it, and deletes both files afterwards. The source snapshots (the English Wiktionary dump alone is about 3 GB) are never downloaded.
- It never pulls the source snapshots. If this commit's build isn't in the cache, it stops and tells you so.
- The load is idempotent, so if it's interrupted, run it again. It takes a few minutes, at one statement per request.
- Prod content arrives as **pending**, and learners only see approved words. See the approval decision in step 9. To approve everything on load instead:

  ```bash
  seed/scripts/load-stage.sh prod --approve
  ```

## 5. Make yourself admin

Sign up on the stage first. Then run this; the key file supplies the account id:

```bash
set -a && . packages/infra/.env.prod.local && set +a && pnpm --filter @rooted-ru/seed make-admin --database rooted-ru-database-prod- --email you@example.com
```

Then open `/admin` on the web. Admin needs two-factor sign-in, so the first visit asks for your password, shows a QR code for an authenticator app (1Password, Google Authenticator, Authy) and ten backup codes, and turns it on once you enter a code. Keep the backup codes somewhere safe: each signs you in once without the app. From then on, signing in on web or in the app asks for a code after your password. Until it's on, every admin procedure answers 403.

## 6. PostHog (analytics)

1. Create a project at eu.posthog.com and copy its project API key (`phc_…`). The key is public by design, because it ships in the app.
2. Web: set `VITE_POSTHOG_KEY` in `packages/infra/.env.dev.local` and `.env.prod.local` (`VITE_POSTHOG_HOST` is already the EU host), then deploy.
3. Native:
   - For Expo Go, set `EXPO_PUBLIC_POSTHOG_KEY` (and `EXPO_PUBLIC_POSTHOG_HOST`) in `apps/native/.env.local`.
   - For store builds, add `"EXPO_PUBLIC_POSTHOG_KEY": "phc_…"` to both profiles in `apps/native/eas.json`.
4. In the PostHog project settings, turn on session replay, heatmaps, exception autocapture and web vitals, and add `rootedrussian.com` and `dev.rootedrussian.com` as authorized domains.

Without consent, the web app counts events with ids kept in memory: no cookie, nothing in localStorage. There is no consent banner: it is off by default. A learner who turns on Help improve Rooted Russian in Settings also gets a persistent id, session replay (all inputs masked), click autocapture, heatmaps, dead clicks and web vitals. Error tracking, surveys and feature flags work either way. Native sends events, screens, app lifecycle events and errors; its session replay needs the development build.

Analytics stays off while the key is empty.

5. So that deleting an account also deletes its PostHog person and events, create a personal API key (PostHog, Settings, Personal API keys) with only the **person: write** scope, limited to this project. Set it as `POSTHOG_PERSONAL_API_KEY` in both stage key files, with the project's numeric id (in the project URL) as `POSTHOG_PROJECT_ID`. Without them, deletion still removes everything in D1, and PostHog's retention ages the events out.

## 7. Payments

The server side is built and waiting. The client purchase flow (RevenueCat SDK on native, Stripe Checkout on web) is the next piece of work once these exist.

**RevenueCat (native):**

1. Create the products in App Store Connect and Play Console:
   - Yearly £39.99 and monthly £4.99.
   - A 7-day free trial on each.
2. In RevenueCat:
   - Create a project with an iOS app (`com.rootedrussian.app`) and an Android app (same id).
   - Attach both products to one entitlement called `premium`.
3. Create the webhook secret:

   ```bash
   openssl rand -base64 32
   ```

4. Add a RevenueCat webhook:
   - URL: `https://api.rootedrussian.com/api/billing/revenuecat`
   - Authorization header: `Bearer <that secret>`
5. Put the same secret in `REVENUECAT_WEBHOOK_SECRET` in `.env.prod.local`, then run `pnpm deploy:prod`. The route answers 404 until the secret exists.
6. Send me the RevenueCat **public SDK keys** (iOS and Android). They aren't secret.

**Stripe (web):** Stripe Managed Payments is the merchant of record, so it handles VAT and sales tax, fraud and disputes.

1. In the Stripe dashboard, turn on Managed Payments and accept its terms (Settings → Managed Payments), in live mode for prod.
2. Put the secret key in `STRIPE_SECRET_KEY` in `.env.prod.local` (`sk_live_…`; dev uses `sk_test_…`).
3. Run the setup. It makes the Rooted Premium product (tax code `txcd_10000000`), the £4.99 monthly and £39.99 yearly prices (VAT included, lookup keys `rooted_premium_monthly` and `rooted_premium_yearly`), the billing portal settings and the webhook to `https://api.rootedrussian.com/api/auth/stripe/webhook`. It writes the webhook's signing secret into `STRIPE_WEBHOOK_SECRET` and prints no keys. Running it again changes nothing that is already right.

   ```bash
   pnpm --filter @rooted-ru/infra stripe-setup prod
   ```

4. Run `pnpm deploy:prod`. Checkout, the portal and the webhook stay off until a stage has both Stripe variables.

Once Stripe is live on a stage, set `PREMIUM_ENFORCED=true` there and deploy. Until then every feature is open. The app stores join the same entitlement when they sell.

## 8. Native release

The full checklist is in [release.md](release.md). In short:

1. Link the project to EAS from `apps/native`. Commit the `app.json` change this makes.

   ```bash
   npx eas-cli login
   ```

   ```bash
   npx eas-cli init
   ```

2. Get an Apple Developer Program membership and a Google Play Console account.
3. Set up signing:

   ```bash
   npx eas-cli credentials
   ```

4. Build in the cloud. EAS builds run on Expo's servers, not your machine.

   ```bash
   npx eas-cli build --profile production
   ```

5. Store listings need:
   - Screenshots.
   - The privacy URL: `https://rootedrussian.com/privacy`.
   - A support email.

## 9. Decisions only you can make

- **Prod content approval.** Options:
  - Approve all 5,000 words on load (`--approve`).
  - Approve in `/admin`, 500 per action.

  Words the seed flagged as held stay pending either way.
- **AI audio (M9).** Pick the voice from the Gemini comparison page; the text pipeline is built and runs from `/admin/ai`.
- **Sign in with Apple and Google.** Optional. Each needs OAuth credentials: an Apple Services ID with a key, and a Google OAuth client.
- **Contact mailboxes.** `/privacy` lists `privacy@rootedrussian.com` and `/terms` lists `hello@rootedrussian.com`. The domain's mail is on iCloud, so add both as iCloud custom-domain addresses, or give me other addresses. Account email goes out from `noreply@` and needs no mailbox.
- **Terms.** `/terms` is a plain-language draft that assumes the law of England and Wales and that you run the app yourself. Have it checked before Premium goes on sale; its Premium section must then set out price, renewal, cancellation and refunds.
- **Workers Paid plan.** The hourly cron fits active learners' FSRS weights, about a second of CPU per learner, ten per run. The Free plan allows 10 ms of CPU per cron run, so the fit needs Workers Paid ($5 a month, 30 seconds per run). On Free, the run stops at the fit: the prune and the Sunday backup (which run first) still happen, and learners keep the default schedule.
- **Year-long sessions.** A daily learner is never asked to sign in again, at the cost of a lost phone staying signed in for a year (end it from Settings, Devices).
- **Breached passwords.** Sign-up, password reset and password change refuse a password known from a data breach. The server sends the first five characters of the password's SHA-1 to Have I Been Pwned and checks the answer itself, so the password never leaves the server. If the service is slow (over 1.5 s) or down, the password is let through rather than blocking sign-up.
- **Session cache.** API calls read the session from a signed cookie that lasts five minutes, so they don't wait on a session lookup first. Every signed-in procedure still checks that the session exists: a read checks alongside its own queries and withholds its answer if the session is gone, adding no wait; a write checks before it runs, adding about one query. A session ended from Devices, by a password reset, by a ban or by deleting the account is refused on its next call, and the app then signs out. Admin procedures read the role in the same query, so a demoted admin loses access at once. Procedures are writes by default; mark one `readProcedure` only if it's a read. A read may settle state any later read would settle too, such as expiring a round past its day, but never records anything from the caller.

## Expo Go on your phone

The native app runs in Expo Go, pointed at dev. The store's Expo Go runs only the latest Expo SDK (58 now), so the app has to move to each new SDK when Expo Go does.

- Expo supports Node 22.13+, 24.3+ and 26+, never odd-numbered releases like 25. Switch before starting Metro:

  ```bash
  nvm use 24
  ```

- `apps/native/.env.local` points the app at dev. Set both URLs: sign-up sends a confirmation link back to the site, and the dev server rejects a link to prod.

  ```bash
  EXPO_PUBLIC_SERVER_URL=https://dev-api.rootedrussian.com
  EXPO_PUBLIC_SITE_URL=https://dev.rootedrussian.com
  ```

- Start Metro, then scan its QR code with the phone on the same Wi-Fi:

  ```bash
  pnpm dev:native
  ```

- Expo Go on Android can't show the daily reminder; iPhone and store builds can.

## Backups and restore

Two layers, both on from the first deploy:

- **D1 Time Travel** restores the whole database to any minute of the last 30 days. Use it for a bad migration, a bad seed load or a bulk mistake in `/admin`. Find the bookmark, then restore (this replaces the database, so everything after that minute is lost):

  ```bash
  npx wrangler d1 time-travel info rooted-ru-database-prod- --timestamp 2027-05-09T02:59:00Z
  ```

  ```bash
  npx wrangler d1 time-travel restore rooted-ru-database-prod- --bookmark <bookmark>
  ```

- **Weekly copies in R2.** Every Sunday the cron writes learners' own data (accounts and their two-factor secrets, study state and rounds, review and practice logs, reports, billing, and words or sentences an editor changed) to the stage's `backups` bucket, as `d1/<date>/<table>.ndjson.gz` with a `manifest.json` of row counts. Eight weeks are kept. Seeded content isn't copied: the seed rebuilds it. The bucket is kept if the stack is ever torn down.

  To restore one learner or one table, download that week's file from the dashboard (R2, the stage's backups bucket), unzip it, and insert the rows you need with `wrangler d1 execute`. Each line is one row, keyed by column name, plus `_rowid`.

## Optional: GitHub Actions again

When the Actions budget is back, CI can deploy too. CI has no wrangler login, so it needs the API token from step 1: put it in `.env.dev.local` first. The dev auth secret on GitHub is also stale. Set all three from the dev key file:

```bash
set -a && . packages/infra/.env.dev.local && set +a && gh secret set CLOUDFLARE_ACCOUNT_ID --body "$CLOUDFLARE_ACCOUNT_ID" && gh secret set CLOUDFLARE_API_TOKEN --body "$CLOUDFLARE_API_TOKEN" && gh secret set BETTER_AUTH_SECRET --body "$BETTER_AUTH_SECRET"
```
