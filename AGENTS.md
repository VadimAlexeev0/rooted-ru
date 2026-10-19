# Repository guidelines

Rooted Russian is a Russian vocabulary app built around spaced repetition (FSRS), for web and mobile. This file is the single source of agent and contributor guidance; `CLAUDE.md` only points here. The product plan and milestones live in [`docs/plan.md`](docs/plan.md). When this file and the code disagree, trust the code and package scripts.

## Layout

pnpm workspace orchestrated by Turborepo.

- `apps/web`: TanStack Start learner app (and later `/admin`), deployed as a Cloudflare Worker.
- `apps/native`: Expo Router app styled with Uniwind and HeroUI Native.
- `apps/server`: Hono Worker. oRPC on `/rpc`, OpenAPI reference on `/api-reference`, Better Auth on `/api/auth/*`.
- `packages/analytics`: typed PostHog event names and properties, shared by web and native. Off when no PostHog key is set.
- `packages/api`: oRPC routers and procedure builders (`publicProcedure`, `protectedProcedure`, `adminProcedure`).
- `packages/auth`: Better Auth config (email/password, admin, Expo and Stripe plugins).
- `packages/content`: pure Russian text helpers (stress marks, ё/е, transliteration, search keys, labels), shared by the API, the seed and later the clients.
- `packages/db`: Drizzle schema and migrations for Cloudflare D1.
- `packages/infra`: Alchemy stack (D1, R2 seed bucket, server Worker, web Worker, domains per stage).
- `packages/study-engine`: pure FSRS scheduling, answer mapping, session building and level estimate. No I/O; `now` is always passed in.
- `packages/ui`: shared shadcn components for web.
- `packages/config`: shared tsconfig.
- `seed`: content sources, pinned snapshot manifest, Python build scripts and `@rooted-ru/seed` (builds the D1 seed SQL). See `seed/README.md`.

- `packages/client`: the shared oRPC client and the study and practice hooks web and native render on.

## Commands

- `pnpm install`: install dependencies and generate env types (varlock).
- `pnpm dev`: run everything. `pnpm dev:web` runs the server and web through `alchemy dev`; `pnpm dev:native` runs Expo.
- `pnpm check` / `pnpm fix`: Ultracite (oxlint + oxfmt) check or autofix.
- `pnpm check-types`: TypeScript across every package, native included.
- `pnpm test`: Vitest in each package. `apps/server` tests run inside workerd against a local D1 with the real migrations applied.
- `pnpm test:lifecycle`: four simulated 90-day learner lives (steady, lapsed, struggling, messy) driven through the real study functions with a simulated clock, checked every day against the pure engine, the review log and the Today and Progress views. Six to eight minutes; writes a day-by-day report per learner to `.scratch/lifecycle/`. `pnpm test` runs a three-week version.
- `pnpm build`: build all packages and apps.
- `pnpm db:generate`: generate a Drizzle migration after a schema change.
- `pnpm deploy:dev`, `pnpm deploy:prod`: deploy the Alchemy `dev` or `prod` stage from this machine, with keys from `packages/infra/.env.<stage>.local` (see `docs/setup.md`).
- `seed/scripts/load-stage.sh <stage>`: load the cached content seed into a stage's D1 without pulling the source snapshots.

`pnpm check`, `pnpm check-types` and `pnpm test` must pass before handing work off. Lefthook runs the same three before every push; GitHub CI runs them too while the free Actions minutes last. The deploy and seed workflows are manual only: deploy and seed from this machine.

## Rules

- **Migrations only.** Change the schema in `packages/db/src/schema`, run `pnpm db:generate`, commit the generated folder. Alchemy applies migrations on deploy. Never push a schema directly, and never hand-edit generated migrations.
- **Env goes through varlock.** Each app declares its variables in `.env.schema` and reads them from the generated `src/env.ts` (or `cloudflare:workers` on the server). Don't read `process.env` directly in app code. Secrets stay in local `.env` files and Alchemy secrets.
- **CORS and trusted origins are an explicit allow-list** from `CORS_ORIGIN` (comma-separated), never `*`. The server also refuses a POST to `/rpc` from any other browser origin.
- **Authorization lives on the server.** Use `protectedProcedure`, `readProcedure` (only for procedures that change nothing) or `adminProcedure` (which also needs two-factor sign-in on); the client never decides access.
- **One API surface.** Web and native both talk to the Hono Worker over oRPC. Don't put data access in TanStack Start server functions.
- **No UI for procedures that don't exist yet.**
- **Learners only see approved content.** Content queries filter on `review = 'approved'` on the server. The seed never overwrites a row with `edited_at` set.
- Don't hand-edit generated files: `apps/web/src/routeTree.gen.ts`, `*/src/env.ts`, `packages/db/src/migrations/**`.

## Code style

Ultracite (oxlint + oxfmt) is the formatter and linter; lefthook runs `ultracite fix` on staged files before each commit. Two Ultracite rules are turned off in `oxlint.config.ts` because generated code (shadcn, TanStack, Expo) uses `function` declarations.

- kebab-case file names, PascalCase components, `useX` hooks.
- Prefer `for...of`, `const`, optional chaining, early returns and explicit error handling.
- Web styling: Tailwind v4 and `packages/ui` components. Native styling: Uniwind `className`; use `style` only where a component doesn't accept class names.
- Tests sit next to the code as `*.test.ts`, with a `test` script in the package.

## Commits and PRs

Imperative commit subjects (`Add study session router`). PRs describe the behaviour change, the affected apps and packages, any schema, migration, env or infra change, and include screenshots for UI changes.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
