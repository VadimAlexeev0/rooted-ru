# Rooted RU: reimplementation plan

Drafted 10 Oct 2026, updated the same day with Vadim's answers. Status: **awaiting approval of the scheduler choice**. Nothing has been scaffolded or implemented.

The old repo (`VadimAlexeev0/Rooted-Russian-Mono`) is a reference for the product's ideas, features, design and domain logic only. No code is copied across. Every package is written fresh against the new stack, with the problems from the 10 Oct review (`reviews/rooted-russian-review-2026-10-10.md`) designed out rather than patched.

---

## 1. Stack (decided)

| Area | Choice |
|---|---|
| Web | TanStack Start, deployed to Cloudflare Workers |
| Native | Expo Router + Uniwind |
| Backend | Hono on Cloudflare Workers |
| API | oRPC |
| Database | Drizzle + SQLite on Cloudflare D1 |
| Auth | Better Auth (email/password, anonymous, admin plugin) |
| Payments | Better Auth Stripe plugin on web (not the boilerplate's Polar); RevenueCat in-app purchases on native, both feeding one server-side entitlement |
| Domain | `rootedrussian.com` |
| Web scope | Full learner app at parity with native, plus `/admin` |
| Monorepo | Turborepo, pnpm (with a `catalog:` for shared versions) |
| Lint/format | Ultracite with oxlint + oxfmt |
| Git hooks | Lefthook |
| Deploy | Everything on Cloudflare, managed by Alchemy |

## 2. Scaffold

### Command

Validated with the better-t-stack planner (dry run, no files written):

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

Ultracite options: `linter: oxlint`, agent and hook integration for Claude. `--payments none` is deliberate, because Stripe goes in by hand (below).

### What the CLI doesn't do, and how the scaffold thread handles it

1. **Stripe through Better Auth.** Add `@better-auth/stripe` to `packages/auth`. The Stripe webhook is served by the Hono Worker at `/api/auth/stripe/webhook`. Subscription state lives in Better Auth's `subscription` table on D1, and the server checks it in an oRPC `entitledProcedure` middleware. The client never decides entitlement.
2. **oxfmt.** Ultracite's oxlint mode should bring oxfmt with it. The scaffold thread confirms that `pnpm check` runs both, and adds oxfmt itself if it doesn't.
3. **TanStack Start on Cloudflare.** Confirm that the generated web app builds with the Cloudflare Vite plugin and runs SSR on a Worker through Alchemy. Web talks to the API over oRPC. It doesn't use Start server functions for data, so web and native share one API surface.
4. **Expo talking to Workers.**
   - The oRPC client base URL comes from `EXPO_PUBLIC_SERVER_URL` through `packages/env`.
   - Add `@better-auth/expo`, with the session kept in SecureStore.
   - The app scheme goes in Better Auth `trustedOrigins`.
   - CORS on the Hono Worker is an explicit allow-list from env, never `*`.
5. **Domains and cookies.** Web on `rootedrussian.com`, API on `api.rootedrussian.com`, under one registrable domain so the Better Auth cookie works with `SameSite=Lax`. Alchemy manages the custom domains.
6. **Migrations, never `db:push`.** Use `drizzle-kit generate`, and Alchemy's D1 resource applies the migrations directory on deploy. Remove the `db:push` script from the scaffold entirely.
7. **Repo hygiene.**
   - Delete any template examples.
   - Add `AGENTS.md` (with `CLAUDE.md` pointing to it).
   - Add GitHub Actions for `check`, `check-types` and `test`.
   - Set up a `dev` and a `prod` Alchemy stage.
8. **Tests.**
   - Vitest per package.
   - `@cloudflare/vitest-pool-workers` for API tests against a real local D1.
   - `check-types` covers native too. The old repo never type-checked native.

## 3. Package layout

```
apps/
  web/        TanStack Start: learner app + /admin
  native/     Expo learner app
  server/     Hono Worker: /rpc (oRPC), /api/auth, webhooks, Workflows, Durable Objects
packages/
  study-engine/  pure scheduling + session building (no I/O)
  content/       Russian text helpers: stress marks, ё/е, transliteration, search normalisation, labels
  db/            Drizzle schema, migrations, query helpers (batched writes, chunked inserts)
  api/           oRPC routers + procedures (public / protected / entitled / admin)
  auth/          Better Auth config (anonymous, admin, expo, stripe plugins)
  client/        shared, platform-free client logic: oRPC client factory, query keys, study-session hook
  analytics/     shared PostHog event names and property types
  ui/            web components (shadcn)
  env/           typed env for server, web, native
  infra/         Alchemy: Workers, D1, R2, Workflows, DOs, domains, secrets
  config/        shared tsconfig
```

`packages/client` is the fix for the copy-pasted `use-home-feed.ts`. Session state, reveal state, answer submission, retries and analytics live in one place, and web and native render on top of it.

## 4. Features to rebuild

Taken from the old app's routes, routers and schema. **MVP** means the minimum before anyone outside uses it.

### Learner (web and native at parity)

| Feature | Notes | Phase |
|---|---|---|
| Sign-up / sign-in, anonymous start | Anonymous users can upgrade without losing progress (Better Auth `onLinkAccount`). A 401 never wipes an anonymous session. | MVP |
| Onboarding | Account, then one profile step (self-reported CEFR level, goals), then straight into a first short session. No placement test. | MVP |
| Study stream | Reveal-first card, then **Got it / Not yet / Already knew this**, with an optional familiarity refinement. Bounded sessions with a clear end. Resume an unfinished session. | MVP |
| Word detail | Senses, translations, stress, audio, forms (declension/conjugation), verb aspect pairs, relations, example sentences with translations, favourite. | MVP |
| Progress | Bucket counts, words learned, streak computed in the learner's time zone, recent activity. | MVP |
| Search | Normalised for stress, ё/е, punctuation and Latin transliteration. Add a word to study from results. | MVP |
| Explore / collections | Curated collections (themes, scenarios, tags) to browse and pull into study. | v1 |
| Preferences | Appearance, session size, audio autoplay, daily goal, time zone. | v1 |
| Practice: matching game | Logged as practice. It does **not** move the SRS schedule (see §5). | v1 |
| Subscription / paywall | Stripe Checkout on web via Better Auth. RevenueCat in-app purchases on native, with a RevenueCat webhook writing into the same `entitlement` table the Stripe plugin updates. The server checks that table; the client never decides. | v1 |
| Account deletion | Required by Apple. It also deletes learning data. | before native release |

### Admin (web only, `adminProcedure` on every call)

| Feature | Notes | Phase |
|---|---|---|
| Vocabulary browser and editor | Status (unreviewed / approved / rejected), bulk status, senses, forms, sentences. | v1 |
| AI review batches | A Durable Object coordinates the active batch. Workflows run LLM enhancement (OpenRouter) and TTS audio (Replicate) into R2. Pause, resume, restart and terminate. | v1 |
| Voice presets | CRUD and a default. | v1 |
| Collections | CRUD, add/remove/reorder words. | v1 |
| Learners dashboard | Overview and per-learner detail. Queries paginated, so they don't hit D1's 100-parameter cap. | v1 |

### Content

- Seeding must be reproducible from a fresh clone. The source inputs (frequency list and dictionary data) are committed or fetched by a script with a checksum. The seed is generated as chunked SQL and applied through a migration-style script, not hand-run.
- Learners only ever see `approved` words. That is decided on the server, and the client gets no switch for it.

### Deliberately not carried over

The `todo` router and table, the `/ai` playground, `/api/seed-admin` (admin bootstrap becomes a one-off CLI script that takes the email from argv), the in-memory waitlist rate limiter, the stubbed learner-control procedures, and the streamdown/mermaid bundle.

## 5. Study engine and scheduling design

### What went wrong last time

| Bug | Root cause | Design rule now |
|---|---|---|
| Abandoned words lost forever | Serving a card created a state row with `nextDueAt = null`, and "has a state row" meant "seen" | **A word has no learning state until it is answered.** Serving is recorded on the session, never on the word. |
| Quick repeats inflate intervals | Stability multiplied by 2.15 on every pass, whatever the gap | **Stability growth depends on elapsed time vs. scheduled interval.** Same-day repeats are short-term steps that can't push a word out by days. |
| Matching game counted as reviews | Practice used the same review path | **Only study-stream answers schedule.** Practice is logged for stats only. |
| Candidate pool shrinks | `LIMIT` applied after joins that fan out rows | Select distinct word ids first, then hydrate the details. |
| Double tap applies a review twice | Read-modify-write without a transaction | Idempotency key per answer plus one `db.batch`. |
| Two sessions from one screen | Session created inside a GET query | Session creation is a mutation with a client-generated id. |
| Stubbed reset calibration | UI shipped ahead of the server | No UI for a procedure that isn't implemented. |

### Scheduler choice: FSRS vs. the old model

**FSRS** (Free Spaced Repetition Scheduler, `ts-fsrs` library)

Pros:
- Gap-dependence is built in. Stability gain is driven by how much the learner had forgotten at review time, so the "quick repeats inflate the schedule" bug can't happen by construction.
- It's benchmarked on very large real review datasets and consistently beats SM-2-style and hand-tuned schedulers at predicting recall.
- One understandable knob, *desired retention* (e.g. 90%), instead of a dozen hand-tuned multipliers.
- Its parameters can be re-fitted from our own `review_log` once we have data, globally or per learner.
- Retrievability gives a principled order for overdue cards ("most likely to be forgotten first").
- `ts-fsrs` is small, maintained and pure TypeScript, so it fits a stateless engine.

Cons:
- It's built for a four-button self-graded flashcard (Again / Hard / Good / Easy). Our three answers, familiarity and calibration probes need a mapping, and "Hard" goes unused.
- It has no notion of prior knowledge. "Already knew this" and familiarity need an initial-stability override that we design ourselves.
- Default parameters come from heavy flashcard users (mostly Anki), who may not behave like casual learners. Re-fitting needs a few thousand reviews.
- Its ~21 weights are opaque. Tuning by hand is harder than with readable multipliers.
- Buckets stop being stored state and become a view derived from FSRS state, so the old bucket rules are rewritten, not reused.

**The old custom model** (mastery + stability multipliers + buckets)

Pros:
- It's shaped around the product: buckets, mastery, prior-known score and calibration were designed together.
- Every tuning value is a readable number in one config, already documented in `LEARNING_SYSTEM.md`, with 21 tests that work as a spec.
- No external dependency.

Cons:
- It's home-grown and has never been checked against real recall data.
- The stability rule ignores elapsed time. Fixing that properly means re-inventing the core of what FSRS already does.
- Mastery, stability and bucket are three sources of truth that can disagree.
- No path to fitting the schedule from data.

**Recommendation: a hybrid.** FSRS decides *when* a word is next due. The old model's product layer stays on top: buckets (derived), prior-knowledge handling, calibration probes and session composition. That keeps what was good about the old design and replaces the part that was buggy.

### Scheduler core: FSRS (recommended)

Use the FSRS model (via `ts-fsrs`, wrapped in our own pure module) as the memory model, rather than re-deriving a custom mastery × stability formula:

- It already handles the gap-dependence the old model lacked. Retrievability at review time drives the stability gain, and same-day reviews use its short-term formula.
- It's widely used and tuned against real review data, and its parameters can later be optimised on our own review logs.
- Mapping the learner's three answers: **Not yet → Again**, **Got it → Good**, **Already knew this → Easy**, with familiarity ("know it well") setting a higher initial stability.

The learner-facing **buckets** (`learning`, `reinforcing`, `stable`, `occasional_check`, `lapsed`) become a derived view of FSRS state (stability, lapses, last rating) for display and session mixing. They are no longer a second source of truth. Known words stay in the system at long intervals.

### Engine API (pure, versioned)

```ts
reviewWord(state | null, answer, now, config) -> { state, repeatInSession: { afterCards } | null }
buildSession({ now, dueStates, candidates, calibration, constraints, config }) -> { cards, composition }
applyCalibrationSignal(calibration | null, signal, config) -> calibration
deriveBucket(state, now, config) -> Bucket
```

- No I/O, no `Date.now()`; `now` is always passed in. The config carries a `version` that is stored on each review.
- **Session mix:** due reviews first (most overdue, lowest retrievability), then lapsed, then new words up to a cap that shrinks when recent fail rate is high, then occasional checks and calibration probes. Similar-looking words are kept apart.
- **In-session repeat:** a "Not yet" card comes back 2–5 cards later as a short-term step. The repeat gets fresh reveal state, keyed by card instance, not word id.
- **Calibration:** probes are ordinary cards chosen near the estimated level. Pass and fail signals update a persisted calibration profile through a pure function. Reset is a real procedure.

### Persistence

| Table | Purpose |
|---|---|
| `user_word_state` | FSRS fields (stability, difficulty, due, reps, lapses, state, last_review), `engine_version`, `row_version` for optimistic concurrency. Created on **first answer** only. |
| `study_session` | id (client-generated), user, kind, created/expires/completed. |
| `study_session_card` | session, position, word, kind (new/review/probe/repeat), served_at, answered_at, answer. Inserts chunked under the D1 parameter cap. |
| `review_log` | Append-only: one row per answer, with idempotency key `(session_id, position)` unique, plus elapsed days, rating, before/after state. This is both analytics and FSRS optimiser input. |
| `practice_log` | Matching game and other practice results. Never read by the scheduler. |
| `learner_calibration` | Persisted calibration profile. |

**Answer flow:** one `db.batch` does three things. It inserts into `review_log` (the unique key makes a retry a no-op), upserts `user_word_state` guarded by `row_version`, and marks the session card answered. Unanswered cards in an expired or completed session simply leave the words in their previous state: new words stay new, due words stay due.

### Testing

- Unit tests for every engine function.
- A **simulation harness**: a synthetic learner with a forgetting curve studies for 90 simulated days. Its invariants:
  - no word is ever stranded (every word with state has a due date; every abandoned word is servable again);
  - intervals never jump on same-day repeats;
  - new-word intake backs off when the fail rate rises.
- API integration tests on local D1 for the regressions: abandoned session, double-submit, concurrent session start, and a candidate pool of 800+ distinct words.

## 6. Security baseline (applies to every milestone)

- Procedures are `public` (marketing only), `protected`, `entitled`, or `admin`. Nothing that writes or spends money is unauthenticated.
- AI and TTS calls only run inside admin-triggered Workflows, and their keys are Alchemy secrets.
- Rate limiting uses Cloudflare's rate-limiting binding, keyed per user and IP, not an in-memory Map.
- `trustedOrigins` and CORS come from typed env, not `process.env`.
- No credentials in the repo. The admin bootstrap is a CLI script.

## 7. Milestones (one thread each)

Each one ends with `check`, `check-types` and tests green, and a deploy to the `dev` stage.

| # | Milestone | Depends on |
|---|---|---|
| M0 | **Scaffold.** Run the CLI, finish the manual steps in §2, CI, Alchemy `dev` stage live on Cloudflare, Better Auth email + anonymous sign-in working on web and native. | — |
| M1a | **Seed data source (with Vadim).** Pick the word list, dictionary/forms and example-sentence sources together; check their licences; decide what gets committed. Output: a short decision doc and a fetch script with checksums. | — (start now) |
| M1 | **Content model and seed.** Words, senses, forms, aspect pairs, relations, sentences, audio refs, collections, tags; a reproducible seed pipeline from the M1a sources; read-only word, search and collection procedures; `packages/content` text helpers. | M0, M1a |
| M2 | **Study engine.** Pure package with the FSRS core, buckets, session builder, calibration, plus the simulation harness. | M0 (can run alongside M1) |
| M3 | **Study API.** Session, review and practice tables; start / answer / complete / resume procedures; batched idempotent writes; D1 integration tests. | M1, M2 |
| M4 | **Shared client and web study.** `packages/client` study hook, then the web study stream, word detail and design tokens. | M3 |
| M5 | **Native study.** Native study stream and word detail on the same hook, Uniwind classes. | M4 |
| M6 | **Onboarding, progress, preferences.** Web and native. | M4 (M5 for the native half) |
| M7 | **Search, explore, collections, favourites.** Web and native. | M1, M4 |
| M8 | **Admin core.** Vocabulary browser/editor, approval, collections, learners dashboard. | M1 |
| M9 | **Admin AI pipeline.** Review-batch Durable Object, enhancement and audio Workflows, R2, voice presets. | M8 |
| M10 | **Payments.** Better Auth Stripe on web, RevenueCat on native with a webhook into the shared entitlement, `entitled` procedures, paywall UI. | M6 |
| M11 | **Practice and analytics.** Matching game (practice log) and PostHog events from `packages/analytics`. | M5 |
| M12 | **Native release.** EAS config, app identifiers and icons, account deletion, store assets, TestFlight build. | M5, M10 |

M1 and M2 can run at the same time, and so can M8 and M4–M7 once M3 lands.

## 8. Decisions and open questions

Decided on 10 Oct 2026:
- The repo is `VadimAlexeev0/rooted-ru` (private), and this plan lives in it as `docs/plan.md`.
- Native purchases use RevenueCat, sharing one server-side entitlement with Stripe on web.
- The domain is `rootedrussian.com` (web on the apex, API on `api.`).
- Web is the full learner app, at parity with native.
- The seed data source is worked out together with Vadim (M1a).

Still open:
1. **Scheduler:** the FSRS hybrid (recommended) or the fixed old model? See §5.
