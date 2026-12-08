# Rooted Russian

[![CI](https://github.com/VadimAlexeev0/rooted-ru/actions/workflows/ci.yml/badge.svg)](https://github.com/VadimAlexeev0/rooted-ru/actions/workflows/ci.yml)

A Russian vocabulary app built on spaced repetition, for web and mobile. Each word comes back just before you'd forget it, next to the words that share its root.

**Live at [rootedrussian.com](https://rootedrussian.com).** A web app, an Expo app and one API, all on Cloudflare.

<p>
  <img src="docs/images/study-round.gif" alt="A first study round on a phone: new words, then quick checks, then the round summary" width="260">
  <img src="docs/images/web-today.png" alt="The Today screen on desktop: the next round, the streak, and words to watch" width="560">
</p>

<p>
  <img src="docs/images/web-word.png" alt="Word detail for дом: meanings, usage note, common phrases and examples with audio" width="410">
  <img src="docs/images/web-welcome.png" alt="The public Welcome page, with the root ход and the words grown from it" width="410">
</p>

<p>
  <img src="docs/images/native-welcome.png" alt="The native app's Welcome screen, with the root ход and the words grown from it" width="240">
  <img src="docs/images/native-new-word.png" alt="A new word card in the native app: дорога, road, with an example sentence" width="240">
  <img src="docs/images/native-quick-check.png" alt="A quick check in the native app: pick the meaning of дорога" width="240">
</p>

<sub>The Expo app on Android, on the same API as the web app above.</sub>

## Engineering highlights

- **A pure scheduling engine.** [`packages/study-engine`](packages/study-engine) wraps FSRS in deterministic functions: no I/O, and `now` is always passed in. It also handles answer mapping, session building, an adaptive level estimate and per-learner weight fitting. An hourly cron job re-fits each active learner's FSRS weights from their own review log. ([docs](docs/study-engine.md))
- **Answers that can't double-apply.** Each answer is one D1 transaction:
  - the word's state, guarded by a row version
  - an append-only log row keyed by session, card and attempt
  - any in-session repeat, the session and the level estimate

  A retried request gets the saved result back. Undo restores the exact previous state. On the client, answers are graded optimistically, with at most one save in flight.

- **Offline study.** A learner downloads a pack and studies without a connection. Rounds replay on the server at the times they were answered, with the device's clock skew corrected.
- **One typed API for two apps.** Web (TanStack Start) and native (Expo) call the same oRPC router and infer its types. The study, practice and paywall logic lives once, in [`packages/client`](packages/client), and both apps render on it.
- **Tests that run the real thing.** 80 test files:
  - API tests run inside workerd, against a local D1 with the real migrations applied.
  - Five simulated learners (steady, lapsed, struggling, messy and offline) study through the API for 60 to 90 days on a simulated clock, with invariants checked every day (`pnpm test:lifecycle`).
- **An AI content pipeline that can be undone.**
  - Admins start enrichment runs as Cloudflare Workflows: durable batches with retries, and a cost estimate before each run.
  - Claude Haiku turned dictionary glosses into learner glosses, picked card sentences and wrote usage notes for 5,000 words, for about $6.50.
  - Every change is recorded, so a whole run can be undone.
  - Likely errors in stress, gender or aspect are flagged for an editor, never changed by the model.
- **Security in depth.**
  - Every procedure picks a builder (public, read, protected, entitled read, admin), so authorization lives on the server.
  - Sessions sit in a five-minute signed cookie cache, but each call still confirms the session exists, so a device signed out elsewhere is refused at once.
  - Admin needs TOTP two-factor.
  - Passwords are checked against Have I Been Pwned by k-anonymity.
  - Rate limits apply per IP, per learner and per email address.
  - The web app has a nonce CSP. The API checks the Origin on cross-site POSTs.
- **Infrastructure as code.** [Alchemy](https://alchemy.run) declares, in TypeScript, two stages of:
  - Workers, D1 and R2
  - Workflows, rate limits and email sending

  Deploys apply migrations. A weekly cron copies learner data to R2, and a test fails if a new learner table is left out of that backup.

- **A reproducible dictionary from open data.**
  - Sources: Wiktionary, Tatoeba, OpenRussian, and frequency lists from subtitles and the web.
  - Snapshots are pinned by checksum in R2 and built by Python scripts into a seed of 5,000 words, with forms, roots, stress and example sentences.
  - Every build is scored against a hand-checked gold set. ([docs](docs/seed.md))

## Architecture

```mermaid
flowchart LR
  web["Web app<br/>TanStack Start on Workers"] -- oRPC --> api
  native["Native app<br/>Expo"] -- oRPC --> api
  api["API Worker<br/>Hono · oRPC · Better Auth"] --> d1[("D1<br/>SQLite")]
  api --> r2[("R2<br/>audio · backups")]
  api --> wf["Workflows<br/>AI enrichment · audio"]
  wf --> models["Claude · Gemini TTS"]
  cron["Hourly cron<br/>FSRS fit · reminders · prune · backup"] --> d1
  pay["Stripe · RevenueCat"] -- webhooks --> api
```

| Area | Choice |
| --- | --- |
| Web | TanStack Start (React), Tailwind v4, shadcn |
| Native | Expo Router, Uniwind, HeroUI Native; runs in Expo Go |
| API | Hono on Cloudflare Workers, oRPC, Better Auth |
| Data | Drizzle on Cloudflare D1; R2 for audio and backups |
| Background | Cloudflare Workflows and Cron Triggers |
| Payments | Stripe on web, RevenueCat on native, one server-side entitlement |
| Analytics | PostHog, consent-gated |
| Tooling | Turborepo, pnpm, Vitest, Ultracite (oxlint + oxfmt), Lefthook, Alchemy |

[`docs/architecture.md`](docs/architecture.md) walks a request through the Worker and has recipes for common changes. [`docs/plan.md`](docs/plan.md) records how the rebuild was planned and the reasons behind each decision.

## Repository

```
apps/
  web/        learner app, public pages and /admin
  native/     Expo learner app
  server/     Hono Worker: /rpc, /api/auth, webhooks, audio, cron, Workflows
packages/
  api/            oRPC routers, procedure builders, domain logic
  auth/           Better Auth config, guards, rate limits, emails
  client/         shared client logic for web and native
  study-engine/   pure FSRS scheduling and session building
  content/        Russian text helpers: stress, ё/е, transliteration, search keys
  db/             Drizzle schema and migrations
  infra/          the Alchemy stack
  ui/, analytics/, config/
seed/          seed sources, Python build scripts, and the SQL builder
scripts/qa/    hand-run checks against a deployed stage
docs/          product, design, engineering and operations docs
```

## Running it

Needs Node 24 and pnpm 10.

```sh
pnpm install
pnpm check         # lint and format
pnpm check-types   # TypeScript across every package, native included
pnpm test          # unit tests, and API tests inside workerd
```

The checks and tests need no accounts or keys. To run the apps, create the local env files. They are gitignored, and each app's `.env.schema` documents its variables:

```sh
# apps/server/.env
BETTER_AUTH_SECRET=<at least 32 random characters>
BETTER_AUTH_URL=http://localhost:3000
CORS_ORIGIN=http://localhost:3001,http://localhost:8081,exp://

# apps/web/.env
VITE_SERVER_URL=http://localhost:3000

# apps/native/.env.local
EXPO_PUBLIC_SERVER_URL=http://localhost:3000
EXPO_PUBLIC_SITE_URL=http://localhost:3001
```

`alchemy dev` keeps its state in Cloudflare, so local development needs a Cloudflare login first (`pnpm exec alchemy profile edit` in `packages/infra`). Then:

```sh
pnpm dev:web      # API on :3000 and web on :3001
pnpm dev:native   # Metro for Expo Go
```

Deploys, keys, seeding and the native release are in [`docs/setup.md`](docs/setup.md).

## How it was built

Built by Vadim Alexeev, with Claude Code as the coding agent. [`AGENTS.md`](AGENTS.md) holds the rules it works by.

## Licence

The code is public to read, not open source: all rights reserved ([`LICENSE`](LICENSE)). The seed data in `seed/data` is CC BY-SA 4.0, as its sources require.
