# Repository guidelines

Rooted Russian is a Russian vocabulary app built around spaced repetition (FSRS). It has a web app, a native app and one API, all on Cloudflare. This file is the single source of agent and contributor guidance; `CLAUDE.md` only points here. When this file and the code disagree, trust the code and package scripts, then fix this file.

## Where to read next

| When you're | Read |
| --- | --- |
| Adding or changing a feature | [`docs/architecture.md`](docs/architecture.md): how the pieces fit, and recipes with code for procedures, tables, pages, screens, Premium, admin, env, cron and email |
| Changing what the product does | [`docs/product-spec.md`](docs/product-spec.md) (screens, answer model, sessions, free and paid) |
| Changing how it looks | [`docs/design-system.md`](docs/design-system.md); [`apps/web/DESIGN.md`](apps/web/DESIGN.md) for the marketing site |
| Planning, or checking a past decision | [`docs/plan.md`](docs/plan.md) (milestones, §8 decisions, what's open) |
| Deploying, keys, prod, the native release | [`docs/setup.md`](docs/setup.md), [`docs/release.md`](docs/release.md) |
| Touching content or the seed | [`seed/README.md`](seed/README.md), [`docs/seed-sources.md`](docs/seed-sources.md) |
| Adding a practice game | [`docs/practice-modes.md`](docs/practice-modes.md) |
| Touching scheduling | [`packages/study-engine/README.md`](packages/study-engine/README.md) |
| Checking a deployed stage by hand | [`scripts/qa/README.md`](scripts/qa/README.md) |

## Layout

A pnpm workspace orchestrated by Turborepo. Apps import packages, never the reverse. Learner and admin data goes through `packages/api` on the server; the apps never touch the database.

- `apps/web`: TanStack Start, deployed as a Cloudflare Worker.
  - Public marketing and SEO pages sit at the top of `src/routes/` and are prerendered.
  - The signed-in learner app is under `src/routes/_auth/`, rendered in the browser.
  - `/admin` is under `src/routes/_auth/admin/`.
  - `src/utils/orpc.ts` is the API client.
- `apps/native`: an Expo Router app that runs in Expo Go, styled with Uniwind and HeroUI Native.
  - Screens are in `app/`, with the tab screens in `app/(tabs)/`. Guards and screen registration are in `app/_layout.tsx`.
  - `utils/orpc.ts` is the API client.
- `apps/server`: the Hono Worker (`src/index.ts`). It serves:
  - oRPC on `/rpc`, and the OpenAPI reference on `/api-reference`
  - Better Auth on `/api/auth/*`
  - the RevenueCat webhook, and word audio from R2 on `/audio/*`
  - the reminder emails' unsubscribe link

  It also runs the hourly cron (`src/cron.ts`) and the AI and audio Workflows. Its tests in `test/` run inside workerd against a local D1 with the real migrations.

- `packages/api`: the oRPC routers (`src/routers/`) and procedure builders (`src/index.ts`). The domain logic behind them is in `study/`, `practice/`, `admin/`, `ai/` and `billing/`.
- `packages/auth`: the Better Auth config:
  - plugins: email and password, admin, two-factor, Expo, Stripe
  - the session cookie cache
  - per-IP rate limits counted in D1
  - account emails (`emails.ts`)
  - guards (`guards.ts`): admin two-factor, breached passwords
- `packages/client`: logic both apps render on, with no platform code:
  - the oRPC client factory and API types (`api.ts`)
  - study session state and its hook
  - the offline pack and outbox
  - practice rounds
  - the Premium gate
  - load-problem copy
  - account and progress helpers

  Anything web and native would both compute belongs here.

- `packages/db`: the Drizzle schema (`src/schema/`, with `auth`, `content`, `study`, `ai`, `billing` and `rate-limit`) and the generated D1 migrations.
- `packages/content`: pure Russian text helpers, shared by the API, the seed and the clients: stress marks, ё/е, transliteration, search keys, glosses, labels and the alphabet.
- `packages/study-engine`: pure FSRS scheduling, answer mapping, session building, the level estimate, stages and weight fitting. It does no I/O, and `now` is always passed in.
- `packages/analytics`: the typed list of PostHog events both apps send. It's off when no PostHog key is set.
- `packages/ui`: shadcn components and the web theme tokens (`src/styles/theme.css`).
- `packages/infra`: the Alchemy stack (`alchemy.run.ts`), with D1, R2, both Workers, Workflows, rate limits, email, domains and the env for each stage. `deploy.sh` deploys a stage.
- `packages/config`: the shared tsconfig.
- `seed`: content sources, the pinned snapshot manifest, Python build scripts, and `@rooted-ru/seed`, which builds the D1 seed SQL.
- `scripts/qa`: hand-run checks against a deployed stage: browser tours, the Android emulator driver and D1 queries.

## Commands

Use Node 24. Expo rejects odd-numbered Node releases.

- `pnpm install`: installs dependencies and generates the env types (varlock).
- `pnpm dev:web`: runs the server on :3000 and web on :3001 through `alchemy dev`. `pnpm dev:native` runs Metro for Expo Go. `pnpm dev` runs everything.
- `pnpm check` / `pnpm fix`: Ultracite (oxlint + oxfmt) check or autofix.
- `pnpm check-types`: TypeScript across every package, native included.
- `pnpm test`: Vitest in each package. `apps/server` tests run inside workerd against a local D1 with the real migrations applied. `pnpm test` also runs a three-week lifecycle.
- `pnpm test:lifecycle`: simulated learner lives: four of 90 days (steady, lapsed, struggling, messy) and a 60-day offline commuter.
  - They're driven through the real study functions with a simulated clock.
  - Every day is checked against the pure engine, the review log, and the Today and Progress views.
  - It takes six to eight minutes and writes a day-by-day report per learner to `.scratch/lifecycle/`.
- `pnpm build`: builds all packages and apps.
- `pnpm db:generate`: generates a Drizzle migration after a schema change. Turbo refuses its prompt outside a terminal UI; then run `pnpm exec drizzle-kit generate --name <name>` in `packages/db`.
- `pnpm deploy:dev`, `pnpm deploy:prod`: deploy that Alchemy stage from this machine, with keys from `packages/infra/.env.<stage>.local` (see `docs/setup.md`). Migrations apply on deploy.
- `seed/scripts/load-stage.sh <stage>`: loads the cached content seed into a stage's D1 without pulling the source snapshots.

Add `--concurrency=2` to turbo commands on a machine short of memory.

`pnpm check`, `pnpm check-types` and `pnpm test` must pass before handing work off. Lefthook runs the same three before every push, and that is the CI. GitHub Actions runs them only while free minutes last, and the deploy and seed workflows are manual, so deploy and seed from a machine.

## Adding a feature

The usual order. [`docs/architecture.md`](docs/architecture.md) has the code pattern for each step.

1. **Schema**, if it stores anything:
   - Edit `packages/db/src/schema/`, and export new tables from `schema/index.ts`.
   - Generate the migration and commit its folder.
2. **Procedure** in the matching file under `packages/api/src/routers/`. Move the logic into a domain folder once it grows. Validate input with zod. Pick the builder by what the procedure does:
   - `readProcedure`: reads. It may settle state any later read would settle too, such as expiring a round past its day, but never records anything from the caller.
   - `protectedProcedure`: anything that writes. It's the default.
   - `entitledReadProcedure`: Premium reads.
   - `adminProcedure`: `/admin`.
   - `publicProcedure`: public pages only.
3. **Tests**:
   - A server test in `apps/server/test/`: sign a learner up, call `/rpc`, and assert on the answer and the D1 rows.
   - Pure logic gets a `*.test.ts` beside it.
4. **Shared logic** in `packages/client` when both apps need it: derived state, copy, gating.
5. **Web and native at parity.**
   - Web: a route under `apps/web/src/routes/_auth/`.
   - Native: a screen under `apps/native/app/`, registered in `app/_layout.tsx`.
   - Both call `orpc.<router>.<procedure>.queryOptions()` or `.mutationOptions()` through TanStack Query.
   - Admin is web only.
6. **Analytics**, if it needs measuring: add the event to `packages/analytics` first.
7. **Docs**:
   - `product-spec.md` for behaviour.
   - `plan.md` §8 for decisions.
   - `setup.md` for new keys.
   - This file for new rules.
8. **Verify**:
   - Run the three checks, then `pnpm deploy:dev`. Never deploy while an AI run is in progress (`scripts/qa/d1.sh "select status, count(*) from ai_run group by status"`).
   - Check web with a browser script from `scripts/qa`.
   - Check native in Expo Go on the Android emulator (`scripts/qa/adb.sh`).

## Rules

- **Migrations only.** Change the schema in `packages/db/src/schema`, run `pnpm db:generate`, and commit the generated folder. Alchemy applies migrations on deploy. Never push a schema directly, and never hand-edit generated migrations.
- **Env goes through varlock and Alchemy.**
  - Each app declares its public variables in `.env.schema`, and varlock generates `src/env.ts`. Native reads that file; web reads `apps/web/src/env.public.ts`, which is typed from it.
  - Server variables and bindings are declared in `serverEnv` in `packages/infra/alchemy.run.ts`. They're typed through `apps/server/cloudflare-env.d.ts` and read as `ENV` from `apps/server/src/env.server.ts`.
  - Don't read `process.env` in app code. Secrets stay in local `.env` files and Alchemy secrets.
- **CORS and trusted origins are an explicit allow-list** from `CORS_ORIGIN` (comma-separated), never `*`. The server also refuses a POST to `/rpc` from any other browser origin.
- **Authorization lives on the server.** Use `protectedProcedure`, `readProcedure` (only for reads, as above) or `adminProcedure` (which also needs two-factor sign-in on); the client never decides access.
  - The session may be the cookie cache's five-minute copy. Read the role, ban or anything else that can change from the database, as `me` and `adminProcedure` do.
- **Premium is decided on the server**, with `entitledReadProcedure` or `requirePremium` (`packages/api/src/billing/entitlement.ts`). Apps show the paywall only when the API refuses (`isPremiumRequired` in `packages/client/src/billing/gate.ts`). Reviews and new words stay free.
- **One API surface.** Web and native both talk to the Hono Worker over oRPC. Don't put data access in TanStack Start server functions.
- **No UI for procedures that don't exist yet.**
- **Learners only see approved content.** Content queries filter on `review = 'approved'` on the server. The seed never overwrites a row with `edited_at` set.
- **Web and native stay at parity** for learner features.
- **Native must run in Expo Go.**
  - Use only libraries Expo Go ships for the current SDK. No config plugins that need native code, and no prebuild.
  - No `import()` in app code: a production bundle can't fetch split chunks in Expo Go. Use static imports, or a lazy `require` for a module that mustn't load at startup (see `apps/native/lib/reminders.ts`).
- **Analytics events carry counts and choices**, never word text or anything a learner typed.
- **Paid AI and TTS calls run only inside admin-started Workflows.**
  - Never call a paid model or voice from a request path or a test.
  - Don't start paid runs without the owner's go-ahead.
- Don't hand-edit generated files: `apps/web/src/routeTree.gen.ts`, `*/src/env.ts`, `packages/db/src/migrations/**`.

## Code style

Ultracite (oxlint + oxfmt) is the formatter and linter. Lefthook runs `ultracite fix` on staged files before each commit. Two Ultracite rules are turned off in `oxlint.config.ts` because generated code (shadcn, TanStack, Expo) uses `function` declarations.

- Names: kebab-case files, PascalCase components, `useX` hooks.
- Prefer `for...of`, `const`, optional chaining, early returns and explicit error handling.
- Comments explain why, in full sentences, on exported functions and anything non-obvious. Match the density of the file you're in.
- Styling:
  - Web: Tailwind v4 and `packages/ui` components.
  - Native: Uniwind `className`. Use `style` only where a component doesn't accept class names.
  - Theme colours live twice: `packages/ui/src/styles/theme.css` for web and `apps/native/global.css` for native.
- Tests sit next to the code as `*.test.ts`, with a `test` script in the package. Server integration tests sit in `apps/server/test/`.
- The lint rules that most often fail a first try:
  - `no-await-expression-member`: assign the awaited value first.
  - `consistent-function-scoping`: move helpers that capture nothing to module scope.
  - `require-await`
  - `promise/avoid-new`: use `Promise.withResolvers()`.
  - `react/no-unescaped-entities`: write ’ in JSX text, not '.
  - `no-await-in-loop`: disable it on the line, with the reason, when the order matters.
- **UI copy:**
  - Direct, warm, a little dry, in short sentences and sentence case.
  - No exclamation marks except on the session end screen.
  - No dashes inside sentences; split the sentence instead. An en dash in a range (1–50) and a dash for an empty value are fine.
  - State what a feature does plainly, without hedging.

## Commits and PRs

Imperative commit subjects (`Add study session router`). PRs describe:

- the behaviour change
- the affected apps and packages
- any schema, migration, env or infra change
- how it was tested, on which stage

Include screenshots for UI changes. Merge with a squash once the checks pass.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
