# Rooted Russian

Russian vocabulary learning built around spaced repetition, for web and mobile.

See [docs/plan.md](docs/plan.md) for the product plan and milestones, and [AGENTS.md](AGENTS.md) for how the repo is organised and the rules for working in it.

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

# apps/native/.env
EXPO_PUBLIC_SERVER_URL=http://localhost:3000
```

`alchemy dev` keeps its state in Cloudflare, so even local development needs a Cloudflare login first (`pnpm exec alchemy profile edit --profile default --add Cloudflare` in `packages/infra`). Then run:

```sh
pnpm dev:web      # server on :3000 and web on :3001 through alchemy dev
pnpm dev:native   # Expo
```

## Deploying

Alchemy manages two shared stages on Cloudflare:

| Stage  | Web                     | API                         |
| ------ | ----------------------- | --------------------------- |
| `dev`  | `dev.rootedrussian.com` | `dev-api.rootedrussian.com` |
| `prod` | `rootedrussian.com`     | `api.rootedrussian.com`     |

`pnpm deploy:dev` and `pnpm deploy:prod` deploy them. They need Cloudflare credentials, the `rootedrussian.com` zone in that Cloudflare account, and `BETTER_AUTH_SECRET`, `CORS_ORIGIN` (the stage's web origin) and `ALCHEMY_PASSWORD` in the environment. D1 migrations from `packages/db/src/migrations` are applied on deploy.
