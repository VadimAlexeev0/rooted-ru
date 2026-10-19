# Rooted Russian

Russian vocabulary learning built around spaced repetition, for web and mobile.

- [AGENTS.md](AGENTS.md): how the repo is organised, the rules for working in it, and the order for adding a feature.
- [docs/architecture.md](docs/architecture.md): how the pieces fit together, with recipes for common changes.
- [docs/plan.md](docs/plan.md): the product plan, milestones and decisions.

## Stack

TanStack Start (web), Expo with Uniwind (native), Hono on Cloudflare Workers, oRPC, Drizzle on Cloudflare D1, Better Auth, Turborepo with pnpm, Ultracite (oxlint + oxfmt) and lefthook. Infrastructure is managed by Alchemy and everything deploys to Cloudflare.

## Getting started

```sh
pnpm install
```

Create the local env files (they are git-ignored; each app's `.env.schema` documents its variables):

```sh
# apps/server/.env
BETTER_AUTH_SECRET=<at least 32 random characters>
BETTER_AUTH_URL=http://localhost:3000
CORS_ORIGIN=http://localhost:3001,http://localhost:8081,exp://

# apps/web/.env
VITE_SERVER_URL=http://localhost:3000

# apps/native/.env.local (or point both at dev, as docs/setup.md does)
EXPO_PUBLIC_SERVER_URL=http://localhost:3000
EXPO_PUBLIC_SITE_URL=http://localhost:3001
```

`alchemy dev` keeps its state in Cloudflare, so even local development needs a Cloudflare login first (`pnpm exec alchemy profile edit --profile default --add Cloudflare` in `packages/infra`). Then run:

```sh
pnpm dev:web      # server on :3000 and web on :3001 through alchemy dev
pnpm dev:native   # Metro for Expo Go (Node 24)
```

Before handing work off, run `pnpm check`, `pnpm check-types` and `pnpm test`. Lefthook runs them before every push.

## Deploying

Alchemy manages two shared stages on Cloudflare:

| Stage  | Web                     | API                         |
| ------ | ----------------------- | --------------------------- |
| `dev`  | `dev.rootedrussian.com` | `dev-api.rootedrussian.com` |
| `prod` | `rootedrussian.com`     | `api.rootedrussian.com`     |

Deploys run from a machine, not from GitHub:

```sh
pnpm deploy:dev
pnpm deploy:prod
```

Each reads its stage's keys from `packages/infra/.env.<stage>.local` (template: `packages/infra/.env.stage.example`) and applies the D1 migrations. [`docs/setup.md`](docs/setup.md) covers the logins, every key, seeding a database and making an admin. The GitHub deploy and seed workflows are manual only.
