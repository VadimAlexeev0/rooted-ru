# Plan and decisions

How Rooted Russian was planned and built, and why each major choice went the way it did. Dates are when a decision was made. [`architecture.md`](architecture.md) describes the code as it is now; this document records how it got there.

Rooted Russian is a rebuild. An earlier version established what the product is for: learning Russian vocabulary with spaced repetition, on web and mobile, with an admin content pipeline. Nothing else was carried over. The UX, visual design, data model, study engine, content and copy were all designed fresh. A review of the earlier code (10 Oct 2026) was used only as a list of pitfalls to design out (§5).

**Status, 19 Oct 2026:**
- **Built and live:**
  - P0, M0–M8, M11 and M13.
  - The AI text pipeline (M9).
  - Payments on the web (M10).
  - The in-repo part of the native release (M12).
- **Prod first deployed:** 17 Oct 2026.
- **Waiting:**
  - The full audio run (M9).
  - Native payments, which need store accounts (M10).
  - The store accounts, builds and review (M12).

---

## 1. Stack

| Area | Choice |
|---|---|
| Web | TanStack Start, deployed to Cloudflare Workers |
| Native | Expo Router + Uniwind, kept runnable in Expo Go |
| Backend | Hono on Cloudflare Workers |
| API | oRPC, typed end to end, one surface for web and native |
| Database | Drizzle + SQLite on Cloudflare D1 |
| Auth | Better Auth (email/password, admin, two-factor) |
| Payments | Better Auth's Stripe plugin on web; RevenueCat in-app purchases on native. Both feed one server-side entitlement |
| Monorepo | Turborepo, pnpm (with a `catalog:` for shared versions) |
| Lint/format | Ultracite with oxlint + oxfmt |
| Git hooks | Lefthook |
| Infrastructure | Everything on Cloudflare, declared in TypeScript with Alchemy |

## 2. Scaffold

The repo started from the better-t-stack CLI:

```sh
pnpm create better-t-stack@latest rooted-ru \
  --frontend tanstack-start native-uniwind \
  --backend hono --runtime workers \
  --api orpc \
  --database sqlite --orm drizzle --db-setup d1 \
  --auth better-auth \
  --payments none \
  --addons turborepo ultracite lefthook \
  --examples none \
  --web-deploy cloudflare --server-deploy cloudflare \
  --package-manager pnpm --git --no-install
```

What the scaffold didn't do, and was added by hand:

1. **Stripe through Better Auth.** `@better-auth/stripe` in `packages/auth`, with its webhook served by the Hono Worker. Its hooks write the shared `entitlement` table (as RevenueCat's webhook does for native), and the server checks it in `entitledReadProcedure` and `requirePremium`. The client never decides entitlement.
2. **One API surface.** The web app talks to the API over oRPC and doesn't use TanStack Start server functions for data, so web and native share one API.
3. **Expo against Workers.**
   - The native session is kept in SecureStore through `@better-auth/expo`.
   - The app scheme is a trusted origin.
   - CORS is an explicit allow-list from env, never `*`.
4. **Domains and cookies.** Web on `rootedrussian.com` and the API on `api.rootedrussian.com` share one registrable domain, so the session cookie works with `SameSite=Lax`. Alchemy manages the custom domains.
5. **Migrations, never `db:push`.** `drizzle-kit generate`, and Alchemy's D1 resource applies the migrations on deploy.
6. **Two stages:** `dev` and `prod`, each with its own Workers, D1 database and R2 buckets.
7. **Tests:**
   - Vitest per package.
   - `@cloudflare/vitest-pool-workers` for API tests inside workerd against a local D1 with the real migrations.
   - Type checks cover native too.

## 3. Package layout

```
apps/
  web/        TanStack Start: marketing pages, the learner app (_auth) and /admin
  native/     Expo learner app (Expo Go)
  server/     Hono Worker: /rpc (oRPC), /api/auth, webhooks, /audio, the hourly cron, Workflows
packages/
  api/           oRPC routers + procedure builders (public / read / protected / entitled read / admin) and the domain logic
  auth/          Better Auth config (admin, two-factor, expo, stripe plugins), rate limits, emails, guards
  client/        shared, platform-free client logic: oRPC client factory, study session state and hook, offline, practice, gating
  analytics/     shared PostHog event names and property types
  study-engine/  pure scheduling + session building (no I/O)
  content/       Russian text helpers: stress marks, ё/е, transliteration, search normalisation, labels
  db/            Drizzle schema and migrations
  ui/            web components (shadcn) and the web theme
  infra/         Alchemy: Workers, D1, R2, Workflows, rate limits, email, domains, env per stage
  config/        shared tsconfig
seed/            seed sources, Python build scripts and @rooted-ru/seed (content.json → SQL)
scripts/qa/      hand-run checks against a deployed stage
```

Typed env comes from varlock (each app's `.env.schema`) and, for the server, from the Alchemy stack.

`packages/client` keeps web and native from drifting apart. Session state, reveal state, answer submission, retries and analytics live in one place, and both apps render on top of it.

## 4. Product scope

**MVP** means the minimum before anyone outside uses it. The product and design spec ([product-spec.md](product-spec.md), [design-system.md](design-system.md)) defines how each capability looks and behaves.

### Learner (web and native at parity)

| Capability | Requirements | Phase |
|---|---|---|
| Accounts | Every learner has an account, created during onboarding (guest accounts were removed on 17 Oct 2026). An expired session never wipes progress. | MVP |
| Onboarding | Short, then straight into studying. The level estimate is adaptive and happens while studying, not as an up-front test. | MVP |
| Study | Short, bounded sessions scheduled by FSRS (§5), with a clear end, resumable, and new words paced to how the learner is doing. | MVP |
| Word detail | Meanings, stress, audio, grammatical forms, aspect pairs, related words, example sentences with translations, save for later. | MVP |
| Progress | Progress from the memory model (words you'd likely recall today), and streaks in the learner's own time zone. | MVP |
| Search | Tolerant of stress marks, ё/е, punctuation and Latin transliteration. Add a word to study from results. | MVP |
| Explore | Curated sets (themes, situations) to browse and pull into study. | v1 |
| Settings | Appearance, session length, audio, daily goal, time zone, target recall. | v1 |
| Practice modes | Game-style practice ([practice-modes.md](practice-modes.md)). Logged separately, never moves the schedule. | v1 |
| Subscription | Stripe on web, RevenueCat on native, one server-side entitlement that the API checks. | v1 |
| Account deletion | Required by Apple. Deletes learning data too. | before native release |

### Admin (web only, `adminProcedure` on every call)

| Capability | Requirements | Phase |
|---|---|---|
| Content editor | Browse, edit and approve words, meanings, forms and sentences. | v1 |
| AI content pipeline | Durable, resumable background jobs (Cloudflare Workflows) that enrich words and generate audio into R2, with editor review. | v1 |
| Curated sets | Create and order Explore sets. | v1 |
| Learners | Overview and per-learner detail, paginated. | v1 |

### Content

- **Sources** ([seed-sources.md](seed-sources.md)):
  - English Wiktionary through wiktextract, for words, forms, senses and examples.
  - Russian Wiktionary, for word roots.
  - wordfreq lemmatised with pymorphy3, for the frequency rank. The rank alone decides which words get in.
  - Tatoeba ru–en pairs and Wiktionary examples, for sentences.

  All are CC BY-SA or CC BY, so the app has a Sources & licences screen, and content rows record their source.
- **Reproducible seed:** a fresh clone can rebuild it. `seed/sources.json` pins each input's checksum, and the snapshots live in an R2 bucket.
- **Review state:** content rows carry `review` (pending, approved, rejected), and learners only ever see approved content. The server decides that; the client has no switch for it.
- **Edits survive:** re-seeding never overwrites a row an editor changed.

## 5. Study engine and scheduling

### Pitfalls designed out

From the review of the earlier code. They are lessons, not code to port.

| Pitfall | Design rule |
|---|---|
| Words shown but never answered disappeared from the schedule | **A word has no learning state until it is answered.** Serving is recorded on the session, never on the word. |
| Quick repeats in one sitting pushed words days out | Scheduling depends on elapsed time; FSRS handles this by construction. |
| Games counted as reviews | **Only study answers schedule.** Practice is logged for stats only. |
| The pool of new words shrank because `LIMIT` ran after joins | Select distinct word ids first, then load details. |
| A double tap applied a review twice | Idempotency key per answer plus one `db.batch`. |
| Opening a screen twice created two sessions | Session creation is a mutation with a client-generated id. |
| UI shipped for procedures that did nothing | No UI for a procedure that isn't implemented. |

### Scheduler: FSRS (10 Oct 2026)

The memory model is FSRS, through the `ts-fsrs` library wrapped in a pure module (`packages/study-engine`).

- It schedules from how much the learner has likely forgotten, so elapsed time is built in, and same-day repeats use its short-term rules.
- One understandable setting, *target recall* (default 90%), which learners can adjust.
- Parameters start from FSRS defaults and are re-fitted per learner from their own reviews once there are enough (an hourly cron job).
- Overdue words are ordered by lowest predicted recall.

The product layer on top:
- **Answer model:** how learners respond to a card, and how that maps onto FSRS ratings (Again, Hard, Good, Easy).
- **Prior knowledge:** words a learner already knows get a higher initial stability, so they don't waste time.
- **Level estimate:** an adaptive estimate from early answers (item-response style), used to pick which new words to introduce.
- **Progress stages:** derived from FSRS state for display only, never stored as a second source of truth.

### Engine API (pure, versioned)

```ts
reviewWord(state | null, answer, now, config) -> { rating, before, state, elapsedDays, repeatInSession, engineVersion }
buildSession({ now, dueStates, candidates, levelEstimate, constraints, config }) -> { cards, composition }
updateLevelEstimate(estimate | null, signal, config) -> estimate
deriveStage(state, config) -> Stage
```

- No I/O and no `Date.now()`: `now` is always passed in. The config carries a `version` that is stored on each review.
- **Session mix:** due words first (lowest predicted recall), then new words near the learner's estimated level. The number of new words shrinks when recent recall drops. Similar-looking words are kept apart.
- **In-session repeat:** a missed word comes back a few cards later as a short-term step. Card state is keyed by card instance, not word id.

### Persistence

Schema in `packages/db/src/schema/study.ts`; procedures in `packages/api/src/routers/study.ts`.

| Table | Purpose |
|---|---|
| `user_word_state` | FSRS fields, `engine_version`, `row_version` for optimistic concurrency, and `write_key` (the review that last wrote it). Created on **first rating** only, and deleted again if that rating is undone. |
| `study_session` | id (client-generated), user, status (active/completed/expired), the learner's `local_date`, and `expires_at` (end of their day). A partial unique index allows one active session per learner. |
| `study_session_card` | (session, `seq`) is the card instance; `sort_key` orders cards so a repeat can be slotted in. Inserts are chunked under D1's 100-parameter cap. |
| `review_log` | Append-only. One row per answer or undo, keyed `(session_id, seq, attempt, kind)`. Holds the answer, rating, before and after state, elapsed days, duration and the level estimate before the answer. The FSRS optimiser's input. |
| `learner_profile` | Level estimate, time zone, session length, daily goal, target recall, fitted FSRS weights. |
| `study_queue` | Words the learner asked to study next ("Study this word", Explore sets). |
| `practice_log` | Practice results. Never read by the scheduler. |

**Answer flow:**
1. The server grades multiple-choice checks; the client only gets the option meanings.
2. It runs `reviewWord`.
3. One `db.batch` (a D1 transaction) writes:
   - the `user_word_state` change, guarded by `row_version`
   - the `review_log` row
   - the card, and any in-session repeat
   - the session
   - the level estimate
4. The log row reads `state_applied` back from `user_word_state` by write key, into a NOT NULL column. So a guarded write that matched no row fails the whole batch instead of passing silently.
5. A retried submit hits the log's unique key and gets the saved result back.

**Undo:** only the session's latest answer, once. It restores the `before` state (or deletes the state the answer created), removes the repeat it added, restores the level estimate and reopens the card.

**Expiry:** a session expires at the end of the learner's local day. Unanswered cards are dropped, so new words stay new and due words stay due.

**Offline:** a learner can download a pack and study without a connection. Rounds replay on the server at the times they were answered, with the device's clock skew corrected.

### Testing

- Unit tests for every engine function.
- **Lifecycle simulations** (`pnpm test:lifecycle`): simulated learners study through the real API in workerd for 60 to 90 days on a simulated clock. Each life checks these invariants every day:
  - no word is ever stranded;
  - intervals never jump on same-day repeats;
  - new-word intake backs off when the fail rate rises.

  The learners are steady, lapsed, struggling, messy and offline.
- API integration tests on local D1 for the pitfalls above: abandoned sessions, double submits, concurrent session starts, and a new-word pool of 800+ distinct words.

## 6. Security baseline

- **Procedure builders:**
  - `publicProcedure` is for public pages only.
  - `readProcedure` is for reads. They may settle state any later read would settle too (a round past its day becomes expired), but never record anything from the caller.
  - `protectedProcedure` is for writes, and is the default.
  - `entitledReadProcedure` is for Premium reads.
  - `adminProcedure` is for `/admin`.

  Nothing that writes or spends money is unauthenticated.
- **Sessions:** every signed-in procedure confirms the session still exists, despite the five-minute cookie cache. Anything that can change mid-session (role, ban, two-factor) is read from the database.
- **Admin** needs two-factor sign-in (TOTP, with backup codes), checked on our procedures and on Better Auth's admin endpoints.
- **Passwords:** sign-up, reset and change refuse passwords known from a breach (a Have I Been Pwned range search, which fails open).
- **AI and TTS:** calls only run inside admin-triggered Workflows, and their keys are Alchemy secrets.
- **Rate limits:**
  - Sign-in, sign-up and reset are counted exactly per IP in D1. Reset and verification emails are also limited per address.
  - API calls (per learner) and paid runs (per admin) use Cloudflare's rate-limiting binding. So do the routes that answer without a session (per IP).
  - Never an in-memory Map.
- **Origins:** `trustedOrigins` and CORS come from typed env. The API also refuses POSTs to `/rpc` from other browser origins.
- **Web headers:** a nonce CSP, HSTS and `frame-ancestors 'none'`. The API sends `X-Frame-Options: DENY` and a same-site resource policy.
- **Credentials:** none in the repo. The admin bootstrap is a CLI script.
- **Backups:** a weekly copy of learner data in R2, kept eight weeks. A test fails if a table tied to a learner isn't copied.

## 7. Milestones

Each one ended with `check`, `check-types` and tests green, and a deploy to the `dev` stage.

| # | Milestone | Depends on |
|---|---|---|
| P0 | **Product and design spec.** Agreed 10 Oct 2026: [product-spec.md](product-spec.md), [design-system.md](design-system.md). UX flows for every MVP capability, the answer model, and one design system shared by web (shadcn tokens) and native (Uniwind tokens). | — |
| M0 | **Scaffold.** The CLI plus §2, the `dev` stage live on Cloudflare, sign-in working on web and native. | — |
| M1a | **Seed data sources.** The word list, dictionary and sentence sources, with their licences checked, and a fetch script with checksums ([seed-sources.md](seed-sources.md)). | — |
| M1 | **Content model and seed.** Words, senses, forms, aspect pairs, relations, sentences, audio refs, collections, tags; a reproducible seed pipeline; read-only word, search and collection procedures; `packages/content`. | M0, M1a |
| M2 | **Study engine.** FSRS core, answer mapping, session builder, level estimate, derived stages, and the simulation harness ([README](study-engine.md)). | M0, P0 |
| M3 | **Study API.** Session, review and practice tables; start, answer, undo and resume; batched idempotent writes; D1 integration tests. | M1, M2 |
| M4 | **Shared client and web study.** The `packages/client` study hook, then web study and word detail. | M3, P0 |
| M5 | **Native study.** The native study stream and word detail, on the same hook. | M4 |
| M6 | **Onboarding, progress, preferences.** Web and native. | M4, M5 |
| M7 | **Search, explore, collections, saved words.** Web and native. | M1, M4 |
| M8 | **Admin core.** Vocabulary browser and editor, approval, collections, learners. | M1 |
| M9 | **Admin AI pipeline.** Model and voice providers, then enrichment and audio Workflows writing to D1 and R2, with editor review. | M8 |
| M10 | **Payments.** Stripe on web, RevenueCat on native into the shared entitlement, entitled procedures, paywall UI. | M6 |
| M11 | **Practice and analytics.** Practice modes and PostHog events from `packages/analytics`. | M5 |
| M12 | **Native release.** EAS config, app identifiers and icons, account deletion, store assets. | M5, M10 |
| M13 | **Search and AI visibility.** Public pages for search engines and AI assistants (§8). | M6 |

## 8. Decisions

**10 Oct 2026, foundations:**
- Native purchases use RevenueCat, sharing one server-side entitlement with Stripe on web.
- Web is the full learner app, at parity with native, not a marketing site.
- Scheduling uses FSRS, with a newly designed product layer on top.
- **Seed:**
  - Sources are Wiktionary (English for the dictionary, Russian for roots), wordfreq with pymorphy3 for frequency, and Tatoeba for sentences.
  - Snapshots are pinned in R2.
  - The top 5,000 lemmas make the MVP.

**16–17 Oct 2026, the AI pipeline (M9):**
- **What it does for each word:**
  - Turns dictionary glosses into short learner glosses, keeping the full text.
  - Checks the example sentences and picks the card sentence.
  - Writes a short usage note, only when there's something useful to say.
  - Flags likely errors in stress, gender, aspect or missing senses.
- **The model:**
  - First choice: DeepSeek V4.1 Flash with low reasoning. In a 16-word trial with no thinking, half the batches came back as unparseable JSON, and the usage notes had wrong grammar. With low thinking, the notes were correct and real data gaps were flagged.
  - Replaced on 17 Oct by Claude Haiku 5.5 with high thinking. Four runs enriched all 5,000 words for about $6.50.
  - The provider is a base URL, a key and a model name, so it stays swappable (`AI_MODEL`).
- **Applying the output:** it's applied automatically. Every change is recorded so a whole run can be undone, and the seed never overwrites it. Likely errors are only flagged to `/admin`; the AI never changes them itself.
- **How it runs:** as a Cloudflare Workflow started from `/admin`, in durable batches of 8 words, 4 at a time, with retries. Each run shows a word and dollar estimate first.
- **Where output lives:** in `word_enrichment` and `word_flag`, never on content rows, so re-seeding keeps it.
- **Audio:**
  - Voice: Gemini 3.8 Flash TTS through Google's API, voice Kore, with a Moscow-teacher style prompt. It was chosen after side-by-side comparisons; a native speaker confirmed it, and stressed text sounded clearer.
  - Rejected:
    - Workers AI: none of its own models speak Russian.
    - Yandex SpeechKit: sanctions make payment unworkable.
    - ElevenLabs.
  - The full run (headword plus card sentence for 5,000 words, about 5.4 hours of audio) is about $5. It's deferred until after release.
  - Until a stage has a voice, web and native fall back to the device's speech.
- **Homographs** spelled the same but stressed differently (за́мок, замо́к) are flagged for a listen.

**17 Oct 2026, launch:**
- **Guest accounts were removed.** Every learner signs up during onboarding, which keeps account deletion, sync and payments simple.
- **Premium is enforced on the web** once Stripe is live, without waiting for the app stores.
- **CI is the pre-push hook.** Lefthook runs `check`, `check-types` and `test` before every push, and deploys run from a developer machine.
- **Search and AI visibility (M13):**
  - One public page list (`apps/web/src/lib/public-pages.ts`) drives the prerender, the sitemap and `/llms.txt`. AI crawlers are allowed on public pages.
  - Comparison pages against Anki, Duolingo, Memrise, Clozemaster and OpenRussian give fair verdicts. They say where the other app wins, and every competitor fact links its official page with a checked date.
  - `/most-common-russian-words` lists the 1,000 commonest approved words, server-rendered from a public procedure.

**19 Oct 2026, speed and hardening:**
- **The D1 databases live in Western Europe**, near the learners. Dev moved there from Eastern North America, and answers went from about 1.3 s to 0.3 s. Prod was created there.
- **Faster answers:**
  - Answers are optimistic: graded locally, with at most one save ahead.
  - The session lives in a five-minute signed cookie cache.
  - Every procedure still checks that the session exists. Writes check before they run; reads check alongside their own queries and withhold the answer if it fails. A device signed out elsewhere is refused on its next call.
- **Admin two-factor, breached-password checks and an Origin check** on API POSTs.
