# Rooted RU: reimplementation plan

Drafted 10 Oct 2026, updated the same day with Vadim's answers. Status: Vadim gave the go-ahead for P0, M0 and M1a on 10 Oct 2026; the P0 spec is agreed. M0 (scaffold), M1 (content and seed) and M2 (study engine) are merged and the dev stage is live and seeded. M3 (study API) is merged, M4 (`packages/client` and the web Welcome, Today, study session and word detail screens) is merged, and M8 (admin: content editor and review queues, curated sets, learners, and the `make-admin` bootstrap in `seed/`) was built on 15 Oct 2026.

**Nothing is carried over from the old product.** The old repo (`VadimAlexeev0/Rooted-Russian-Mono`) only tells us what the product is for: learning Russian vocabulary with spaced repetition, on web and mobile, with an admin content pipeline. The UX, visual design, data model, study engine, content and copy are all designed fresh. The 10 Oct review of the old code (`reviews/rooted-russian-review-2026-10-10.md`) is used only as a list of pitfalls to avoid.

---

## 1. Stack (decided)

| Area | Choice |
|---|---|
| Web | TanStack Start, deployed to Cloudflare Workers |
| Native | Expo Router + Uniwind |
| Backend | Hono on Cloudflare Workers |
| API | oRPC |
| Database | Drizzle + SQLite on Cloudflare D1 |
| Auth | Better Auth (email/password, admin plugin) |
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

1. **Stripe through Better Auth.** Add `@better-auth/stripe` to `packages/auth`. The Stripe webhook is served by the Hono Worker at `/api/auth/stripe/webhook`. Its hooks write the shared `entitlement` table (with RevenueCat's webhook for native), and the server checks it in `entitledReadProcedure` and `requirePremium`. The client never decides entitlement.
2. **oxfmt.** Ultracite's oxlint mode should bring oxfmt with it. The scaffold thread confirms that `pnpm check` runs both, and adds oxfmt itself if it doesn't.
3. **TanStack Start on Cloudflare.** Confirm that the generated web app builds with the Cloudflare Vite plugin and runs SSR on a Worker through Alchemy. Web talks to the API over oRPC. It doesn't use Start server functions for data, so web and native share one API surface.
4. **Expo talking to Workers.**
   - The oRPC client base URL comes from `EXPO_PUBLIC_SERVER_URL`, typed by varlock in `apps/native/src/env.ts`.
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
   - `check-types` covers native too.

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

Typed env comes from varlock (each app's `.env.schema`) and, for the server, from the Alchemy stack. There is no separate env package. [`architecture.md`](architecture.md) describes how the pieces fit and how to add to them.

`packages/client` keeps web and native from drifting apart. Session state, reveal state, answer submission, retries and analytics live in one place, and web and native render on top of it.

## 4. Product scope

These are the capabilities the product needs. How each one looks and behaves is designed fresh in the product and design spec (milestone P0), not copied from the old app. **MVP** means the minimum before anyone outside uses it.

### Learner (web and native at parity)

| Capability | Requirements | Phase |
|---|---|---|
| Accounts | Every learner has an account, created during onboarding (decided 17 Oct 2026: guest accounts removed). Email/password; social sign-in decided in P0. An expired session never wipes progress. | MVP |
| Onboarding | Short, then straight into studying. The level estimate is adaptive and happens while studying, not as an up-front test. | MVP |
| Study | Short, bounded sessions scheduled by FSRS (§5), with a clear end, resumable, and new words paced to how the learner is doing. The answer model and card design come from P0. | MVP |
| Word detail | Meanings, stress, audio, grammatical forms, aspect pairs, related words, example sentences with translations, save for later. | MVP |
| Progress | Honest progress based on the memory model (e.g. words you'd likely recall today), streaks in the learner's own time zone. | MVP |
| Search | Tolerant of stress marks, ё/е, punctuation and Latin transliteration. Add a word to study from results. | MVP |
| Explore | Curated sets (themes, situations) to browse and pull into study. | v1 |
| Settings | Appearance, session length, audio, daily goal, time zone, target recall. | v1 |
| Practice modes | Game-style practice. Logged separately, never moves the schedule. | v1 |
| Subscription | Stripe on web through Better Auth, RevenueCat in-app purchases on native, both writing one server-side entitlement that the API checks. | v1 |
| Account deletion | Required by Apple. Deletes learning data too. | before native release |

### Admin (web only, `adminProcedure` on every call)

| Capability | Requirements | Phase |
|---|---|---|
| Content editor | Browse, edit and approve words, meanings, forms and sentences. | v1 |
| AI content pipeline | Durable, resumable background jobs (Cloudflare Workflows) that draft enrichment and generate audio into R2 for an editor to review. Model and voice providers are chosen in M9. | v1 |
| Curated sets | Create and order Explore sets. | v1 |
| Learners | Overview and per-learner detail, paginated. | v1 |

### Content

- Sources (decided 10 Oct 2026, see `docs/seed-sources.md`): English Wiktionary via wiktextract for words, forms, senses and examples; Russian Wiktionary for word roots; wordfreq lemmatised with pymorphy3 for the frequency rank, which alone decides which words get in; Tatoeba ru–en pairs and Wiktionary examples for sentences. All CC BY-SA or CC BY, so the app has a Sources & licences screen and content rows record their source and licence.
- Seeding is reproducible from a fresh clone: `seed/sources.json` pins each input's checksum, snapshots live in our own R2 bucket (`rooted-ru-seed`), and `seed/scripts/fetch.py pull` gets them. The seed workflow publishes snapshots on PRs, and every merge that changes the seed reloads the dev database.
- Content rows carry a `review` state (pending, approved, rejected). The seed writes pending rows; dev is seeded with everything approved so the app has words to show, and prod waits for editors (M8). Re-seeding never overwrites a row an editor changed.
- Learners only ever see approved content. The server decides that; the client has no switch for it.

## 5. Study engine and scheduling design

### Pitfalls to design out

These come from the review of the old code. They are lessons, not code to port.

| Pitfall | Design rule |
|---|---|
| Words shown but never answered disappeared from the schedule | **A word has no learning state until it is answered.** Serving is recorded on the session, never on the word. |
| Quick repeats in one sitting pushed words days out | Scheduling depends on elapsed time; FSRS handles this by construction. |
| Games counted as reviews | **Only study answers schedule.** Practice is logged for stats only. |
| The pool of new words shrank because `LIMIT` ran after joins | Select distinct word ids first, then load details. |
| A double tap applied a review twice | Idempotency key per answer plus one `db.batch`. |
| Opening a screen twice created two sessions | Session creation is a mutation with a client-generated id. |
| UI shipped for procedures that did nothing | No UI for a procedure that isn't implemented. |

### Scheduler: FSRS (decided 10 Oct 2026)

The memory model is FSRS, through the `ts-fsrs` library wrapped in our own pure module.

- It schedules from how much the learner had likely forgotten, so elapsed time is built in and same-day repeats use its short-term rules.
- One understandable setting, *target recall* (default 90%), which learners can adjust.
- Parameters start from FSRS defaults and are re-fitted from our own `review_log` once there's enough data, first globally, later per learner.
- Overdue words are ordered by lowest predicted recall.

The product layer on top is designed fresh in P0 and M2:
- **Answer model.** How learners respond to a card and how that maps onto FSRS ratings (Again / Hard / Good / Easy). Self-rating, typed recall and multiple choice are all candidates.
- **Prior knowledge.** Words a learner already knows get a higher initial stability so they don't waste time.
- **Level estimate.** An adaptive estimate from early answers (item-response style), used to pick which new words to introduce.
- **Progress stages.** Learner-facing stages are derived from FSRS state for display only, never stored as a second source of truth.

### Engine API (pure, versioned)

```ts
reviewWord(state | null, answer, now, config) -> { rating, before, state, elapsedDays, repeatInSession: { afterCards, prompt, planned } | null, engineVersion }
buildSession({ now, dueStates, candidates, levelEstimate, constraints, config }) -> { cards, composition }
updateLevelEstimate(estimate | null, signal, config) -> estimate
deriveStage(state, config) -> Stage
```

- No I/O, no `Date.now()`; `now` is always passed in. The config carries a `version` that is stored on each review.
- **Session mix:** due words first (lowest predicted recall), then new words near the learner's estimated level, up to a cap that shrinks when recent recall drops. Similar-looking words are kept apart.
- **In-session repeat:** a missed word comes back a few cards later as a short-term step. Card state is keyed by card instance, not word id.
- **Level estimate:** updated by a pure function from answers on new words, persisted per learner, and resettable.

### Persistence (built in M3)

Schema in `packages/db/src/schema/study.ts`; procedures in `packages/api/src/routers/study.ts` (`study.start`, `session`, `answer`, `undo`, `today`, `queue`, `unqueue`).

| Table | Purpose |
|---|---|
| `user_word_state` | FSRS fields (phase, stability, difficulty, due, last_review, scheduled_days, learning_step, reps, lapses), `engine_version`, `row_version` for optimistic concurrency, and `write_key` (the review that last wrote it). Created on **first rating** only; deleted again if that rating is undone. |
| `study_session` | id (client-generated), user, status (active/completed/expired), the learner's `local_date`, `expires_at` (end of their day), planned cards and repeat budget. A partial unique index allows one active session per learner. |
| `study_session_card` | (session, `seq`) is the card instance; `sort_key` orders cards so a repeat can be slotted in; prompt, source (due/new/repeat), Check `options` (word ids), `added_by` for repeats. Inserts chunked under D1's 100-parameter cap. |
| `review_log` | Append-only. One row per answer or undo, keyed `(session_id, seq, attempt, kind)`: attempt 0 can be undone once, then answered as attempt 1. Holds the answer, rating, before/after state, elapsed days, duration and the level estimate before the answer. Analytics and FSRS optimiser input (drop answers that have an undo row). |
| `learner_profile` | Level estimate, time zone, session length, daily goal, target recall, onboarding starting point. Replaces the planned `learner_level`. |
| `study_queue` | Words the learner asked to study next ("Study this word", Explore sets). Cleared for a word once it is rated. |
| `practice_log` | Matching game and other practice results. Never read by the scheduler. |

**Answer flow:** the server grades Checks (the client only gets option meanings), runs `reviewWord`, then one `db.batch` (a D1 transaction) writes the `user_word_state` change guarded by `row_version`, the `review_log` row, the card, any in-session repeat, the session (completed when no cards are left) and the level estimate. The log row reads `state_applied` back from `user_word_state` by write key into a NOT NULL column, so a guarded write that matched no row fails the whole batch instead of passing silently. A retried submit hits the log's unique key and gets the saved result back. Cards must be answered in order.

**Undo:** only the session's latest answer, once. It restores the `before` state (or deletes the state the answer created), removes the repeat it added, restores the level estimate, reopens the card and logs an undo row. The 5-second window is the client's job.

**Expiry:** a session expires at the end of the learner's local day; unanswered cards are dropped, so new words stay new and due words stay due.

**Accounts:** there are no guest accounts (removed 17 Oct 2026). Web sends *Start learning* to sign-up and then onboarding; native asks the onboarding questions first and creates the account just before the paywall and the first round.

### Testing

- Unit tests for every engine function.
- A **simulation harness**: a synthetic learner with a forgetting curve studies for 90 simulated days. Its invariants:
  - no word is ever stranded (every word with state has a due date; every abandoned word is servable again);
  - intervals never jump on same-day repeats;
  - new-word intake backs off when the fail rate rises.
- API integration tests on local D1 for the pitfalls above: abandoned session, double-submit, concurrent session start, and a new-word pool of 800+ distinct words.

## 6. Security baseline (applies to every milestone)

- **Procedure builders:**
  - `publicProcedure` is for public pages only.
  - `readProcedure` is for reads. They may settle state any later read would settle too (a round past its day becomes expired), but never record anything from the caller.
  - `protectedProcedure` is for writes, and is the default.
  - `entitledReadProcedure` is for Premium reads.
  - `adminProcedure` is for `/admin`.

  Nothing that writes or spends money is unauthenticated.
- **Sessions:** every procedure confirms the session still exists, despite the five-minute cookie cache. Anything that can change mid-session (role, ban, two-factor) is read from the database.
- **Admin** needs two-factor sign-in (TOTP, with backup codes), checked on our procedures and on Better Auth's admin endpoints.
- **Passwords:** sign-up, reset and change refuse passwords known from a breach (Have I Been Pwned range search; fails open).
- **AI and TTS:** calls only run inside admin-triggered Workflows, and their keys are Alchemy secrets.
- **Rate limits:**
  - Sign-in, sign-up and reset are counted exactly per IP in D1.
  - API calls, per learner, and paid runs, per admin, use Cloudflare's rate-limiting binding.
  - Never an in-memory Map.
- **Origins:** `trustedOrigins` and CORS come from typed env, not `process.env`. The API also refuses POSTs to `/rpc` from other browser origins.
- **Web headers:** a nonce or hash CSP, HSTS, `frame-ancestors 'none'`. The API sends `X-Frame-Options: DENY` and a same-site resource policy.
- **Credentials:** none in the repo. The admin bootstrap is a CLI script.

## 7. Milestones (one thread each)

Each one ends with `check`, `check-types` and tests green, and a deploy to the `dev` stage.

**Status, 19 Oct 2026:**
- **Built and live:** P0, M0–M8, M11 and M13; the M9 text pipeline; M10 on the web (Stripe); the in-repo part of M12. Prod was first deployed on 17 Oct 2026.
- **Waiting:**
  - M9's full audio run, deferred by Vadim.
  - M10 on native (RevenueCat, which needs store accounts).
  - M12's store accounts, builds and review.

  §9 lists what's left before launch.

| # | Milestone | Depends on |
|---|---|---|
| P0 | **Product and design spec (with Vadim).** Agreed 10 Oct 2026: [product-spec.md](product-spec.md), [design-system.md](design-system.md). Fresh UX flows for every MVP capability, the answer model, visual identity and a design system shared by web (shadcn tokens) and native (Uniwind tokens). Output: a spec in `docs/` plus clickable designs. | — (start now) |
| M0 | **Scaffold.** Run the CLI, finish the manual steps in §2, CI, Alchemy `dev` stage live on Cloudflare, Better Auth email + anonymous sign-in working on web and native. | — |
| M1a | **Seed data source (with Vadim).** Pick the word list, dictionary/forms and example-sentence sources together; check their licences; decide what gets committed. Output: a short decision doc and a fetch script with checksums. | — (start now) |
| M1 | **Content model and seed.** Words, senses, forms, aspect pairs, relations, sentences, audio refs, collections, tags; a reproducible seed pipeline from the M1a sources; read-only word, search and collection procedures; `packages/content` text helpers. | M0, M1a |
| M2 | **Study engine.** Pure package: FSRS core, answer mapping, session builder, level estimate, derived stages, plus the simulation harness. Built in `packages/study-engine` (see its README). For M1/M3: new-word candidates need a `frequencyRank` and optional `confusableKeys` (e.g. a root id), and `review_log` stores the `before` state and `engineVersion` that `reviewWord` returns. | M0, P0 answer model |
| M3 | **Study API.** Session, review and practice tables; start / answer / complete / resume procedures; batched idempotent writes; D1 integration tests. | M1, M2 |
| M4 | **Shared client and web study.** `packages/client` study hook, then web study and word detail built to the P0 design. | M3, P0 |
| M5 | **Native study.** Native study stream and word detail on the same hook, Uniwind classes. | M4 |
| M6 | **Onboarding, progress, preferences.** Web and native. | M4 (M5 for the native half) |
| M7 | **Search, explore, collections, favourites.** Web and native. | M1, M4 |
| M8 | **Admin core.** Vocabulary browser/editor, approval, collections, learners dashboard. | M1 |
| M9 | **Admin AI pipeline.** Pick model and voice providers, then enrichment and audio Workflows writing to R2, with editor review. | M8 |
| M10 | **Payments.** Better Auth Stripe on web, RevenueCat on native with a webhook into the shared entitlement, `entitled` procedures, paywall UI. | M6 |
| M11 | **Practice and analytics.** Practice modes from P0 (practice log) and PostHog events from `packages/analytics`. | M5 |
| M12 | **Native release.** EAS config, app identifiers and icons, account deletion, store assets, TestFlight build. | M5, M10 |
| M13 | **Search and AI visibility.** Decided with Vadim on 17 Oct 2026. Groundwork: one public page list (`apps/web/src/lib/public-pages.ts`) drives the prerender and the generated sitemap; schema.org JSON-LD; `/llms.txt`; AI crawlers allowed on public pages; store links in `apps/web/src/lib/store-links.ts` (badges show disabled until set). Then `/how-it-works`, `/faq`, comparison pages (`/compare/anki`, `/compare/duolingo`, `/compare/memrise`, `/compare/clozemaster`, `/compare/openrussian`, `/alternatives/duolingo`) a "best Russian vocabulary apps" roundup, and `/learn` guides that take one learner problem each (stress, review piles, stalling after Duolingo, which words first, remembering words). Comparison pages carry sourced "what learners say" complaints with our answer, or say plainly where we don't solve it. Follow-up, done 17 Oct 2026: `/most-common-russian-words` lists the 1,000 commonest approved words with stress, romanisation and main meaning, server-rendered from the public `words.common` procedure (mat and vulgar registers left off). Rules: English only, prices in GBP from `PLANS`; vocabulary first is the argument; Rooted Russian is the vocabulary part, not a complete course, and the pages don't name things to pair it with; fair verdicts that say where the other app wins; every competitor fact links its official page with a checked date; pages credited to Vadim Alexeev; store badges lead the call to action. | M6 |

P0, M0 and M1a can start at once. M1 and M2 can run at the same time, and so can M8 and M4–M7 once M3 lands.

## 8. Decisions and open questions

Decided on 10 Oct 2026:
- The repo is `VadimAlexeev0/rooted-ru` (private), and this plan lives in it as `docs/plan.md`.
- Native purchases use RevenueCat, sharing one server-side entitlement with Stripe on web.
- The domain is `rootedrussian.com` (web on the apex, API on `api.`).
- Web is the full learner app, at parity with native.
- The seed data source is worked out together with Vadim (M1a).
- Nothing from the old product is carried over; UX, design, engine and content are all new.
- Scheduling uses FSRS, with a newly designed product layer on top.
- Seed sources (M1a): Wiktionary (English for the dictionary, Russian for roots), wordfreq + pymorphy3 for frequency, Tatoeba for sentences, snapshots pinned in R2, top 5,000 lemmas for MVP. Details in `docs/seed-sources.md`.

Decided on 16 Oct 2026 (M9, AI pipeline):
- Text model: DeepSeek V4.1 Flash, called directly through the DeepSeek API with Vadim's key (`DEEPSEEK_API_KEY`). It replaces the OpenCode Go plan, whose terms are aimed at coding agents. The provider is just a base URL, key and model name, so it stays swappable.
- Tasks for each word:
  - Clean up glosses into short learner glosses, keeping the full text.
  - Check example sentences and pick the card sentence.
  - Write a short usage note.
  - Flag likely errors (stress, gender, aspect, missing senses).
- Thinking mode: DeepSeek's "low" reasoning effort (`AI_REASONING`, default `low`). Decided on 16 Oct 2026 from a 16-word trial on the most frequent words:
  - With no thinking, half the batches came back as unparseable JSON, and usage notes had wrong grammar (за "during" taking the instrumental) or rambled.
  - Low thinking wrote correct notes and flagged real data gaps (что and как missing their "what" and "how" senses, "с (s)" as a lemma).
  - Cost is about $0.002 per word, against $0.0003 with no thinking. A 5,000-word run is about $10 at peak prices, or half that off-peak, and takes a few hours.
- Output is applied automatically, with no editor approval. Every AI change is recorded so it can be undone, and the seed never overwrites it.
- Exception: likely errors (stress, gender, aspect, missing senses) are only flagged to /admin. The AI never changes them itself.
- Usage notes are two or three English sentences, written only when there's something useful to say.
- It runs as a Cloudflare Workflow started from /admin, in batches, resumable.
- Spending: each run shows an estimate first. There is no hard cap.
- Audio: headword plus card sentence, using Google Gemini 3.1 Flash TTS on Replicate (`google/gemini-3.1-flash-tts`, voice `Kore`, `ru-RU`). The text is sent with its stress marks.
  - Chosen on 16 Oct 2026 from a side-by-side comparison with Inworld Realtime TTS-2. A native speaker confirmed it, and the stressed text sounded slightly clearer.
  - Rejected: Workers AI (none of its own models speak Russian; partner models are billed outside the included allowance), Yandex SpeechKit (sanctions make payment unworkable), and ElevenLabs v4 (not on Replicate).
  - Headwords spelled the same but stressed differently (за́мок / замо́к) are flagged in /admin for a listen.
  - Learners get a choice of voice later.
  - Cost: Replicate charges $2 per 1M input tokens and $0.04 per 1,000 audio tokens, at about 25 audio tokens per second. A full run (headword plus card sentence for 5,000 words) comes to about $28, likely $20–35.
  - Before release, only a 100-word pilot runs (about $0.55). The full run comes after release.

Built on 16 Oct 2026 (M9 text pipeline):
- `/admin/ai`: estimate (words and dollars) before every run, start, cancel, per-run undo, and the flag queue. The admin word page shows a word's AI output, with undo, and its flags.
- Output lives in `word_enrichment` (one `current` row per word) and `word_flag`, never on content rows, so re-seeding keeps it. Learners get the learner gloss on cards and lists, the AI's card sentence first, hidden sentences left out, and the usage note on word detail.
- The run is the `EnrichWorkflow` on the server Worker: one durable step per batch of 8 words, 4 at a time, with retries. A batch that still fails counts as failed and the run carries on.

Built on 16 Oct 2026 (M9 audio plumbing, switched off):
- An audio run records each headword and its card sentence (the AI's pick, else the first example) with the stage's voice, stores WAV clips in the stage's `audio` R2 bucket, and serves them from the server Worker at `/audio/<key>`. The `AudioWorkflow` makes one durable step per 5 words, 2 at a time. Homographs get a flag for a listen. Undo deletes a run's clips.
- Web and native play the recording when a word has one and fall back to the device voice. Card example sentences get a play button only when recorded.
- Off by default: a stage records nothing until `TTS_PROVIDER` is `google` or `replicate` and that provider's key is set. `TTS_MODEL`, `TTS_VOICE` (default Kore) and `TTS_STYLE` pick the voice. Every run shows clips, minutes and dollars before it starts.

Changed on 17 Oct 2026 (these replace the 16 Oct choices above):
- Text model: Claude Haiku 5.5 with high thinking (`AI_MODEL=claude-haiku-5-5`, the default; `deepseek-flash` still works). Runs 5–10 enriched all 5,000 words for about $6.50 in total.
- Voice: Gemini 3.8 Flash TTS called directly through Google's Gemini API (`TTS_PROVIDER=google`), voice Kore, with the Moscow-teacher style prompt. Vadim confirmed the voice.
- Audio cost: $0.50 per 1M text tokens and $9 per 1M audio tokens until 31 Dec 2026, then double. The full run (headword plus card sentence for 5,000 words, about 5.4 hours of audio) comes to about $5. The free tier allows only 10 requests a day, which isn't enough.
- Premium is enforced on the web once Stripe is live, without waiting for the app stores. The native app ships later (M12).

Still open:
- M9 audio: the full run. Deferred by Vadim on 17 Oct 2026.

## 9. Release readiness (17 Oct 2026)

What stands between dev and a web launch, from a full review of the product on dev. Native ships later (M12).

Code, done in this branch:
1. **Premium tells the truth.** The paywall stops calling Typing and listening "Soon" (both card types exist). The Stripe product description lists what Premium actually adds (practice games, every Explore set, Type and Listen cards), and the setup script updates the description on an existing product too.
2. **Gating works end to end.** With `PREMIUM_ENFORCED=true` on dev, a free learner gets the paywall (not an error) for practice, locked sets and the Type/Listen toggles. A Premium learner gets everything. Reviews and new words stay free.
3. **Terms cover Premium.** The Premium section states the price, the trial, renewal, cancelling, refunds, and that Stripe (Managed Payments) is the seller on the web. Vadim reviews it before launch.
4. **Multi-day scheduling is checked on dev.** A QA script backdates a learner's schedule by a day and confirms the next round leads with due reviews, in order.
5. **Distractor audit.** A QA script samples Check options across parts of speech and frequency bands. Bad patterns get fixed in the picker or flagged in the seed.
6. **Plan drift fixed.** §8 records the models actually used (Claude Haiku for text, Gemini 3.8 Flash TTS from Google for audio) and the audio cost.

Needs Vadim:
- **CI:** settled on 17 Oct 2026: there's no spend on GitHub Actions. Lefthook's pre-push hook runs `check`, `check-types` and `test`, and that is the CI. Deploys and seed loads run from a machine.
- **Prod accounts:** live Stripe keys, Managed Payments switched on in live mode, the setup script run against live, a real checkout. Prod email sending and the hello@ and support mailboxes.
- **Legal:** a final read of the terms and the privacy policy.
- **Audio:** deferred. Paid Gemini TTS for 5,000 headwords plus card sentences is about $5 (17 Oct 2026 prices; they double on 1 Jan 2027). The free tier allows 10 requests a day.

Then, with Vadim's go:
- **First prod deploy:** `pnpm deploy:prod`, the prod seed, copying AI runs 7–10 and the Explore sets to prod, `PREMIUM_ENFORCED=true`, and a smoke test with the QA scripts against prod.
