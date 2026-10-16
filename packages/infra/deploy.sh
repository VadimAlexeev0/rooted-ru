#!/usr/bin/env bash
# Deploys one Alchemy stage from this machine, with keys from a local,
# gitignored env file, so deploys don't depend on GitHub Actions.
#
#   pnpm deploy:dev     # or: packages/infra/deploy.sh dev
#   pnpm deploy:prod
#
# Reads packages/infra/.env.<stage>.local (copy .env.stage.example to start).
# Extra arguments go to `alchemy deploy`, e.g. `plan` instead: STAGE_CMD=plan.
set -euo pipefail
cd "$(dirname "$0")"
stage="${1:?usage: deploy.sh <dev|prod> [alchemy args]}"
shift
file=".env.$stage.local"
if [ ! -f "$file" ]; then
	echo "Missing packages/infra/$file. Copy .env.stage.example and fill it in (docs/setup.md)." >&2
	exit 1
fi
set -a
# shellcheck disable=SC1090
. "./$file"
set +a
# An empty token line would override the browser login; drop it.
if [ -z "${CLOUDFLARE_API_TOKEN:-}" ]; then
	unset CLOUDFLARE_API_TOKEN
fi
missing=()
for name in CLOUDFLARE_ACCOUNT_ID BETTER_AUTH_SECRET CORS_ORIGIN; do
	if [ -z "${!name:-}" ]; then
		missing+=("$name")
	fi
done
if [ ${#missing[@]} -gt 0 ]; then
	echo "$file is missing: ${missing[*]}" >&2
	exit 1
fi
if [ "${#BETTER_AUTH_SECRET}" -lt 32 ]; then
	echo "BETTER_AUTH_SECRET in $file must be at least 32 characters." >&2
	exit 1
fi
if [ "$stage" = "prod" ]; then
	read -r -p "Deploy to prod (rootedrussian.com)? [y/N] " answer
	[ "$answer" = "y" ] || exit 1
fi
exec pnpm exec alchemy "${STAGE_CMD:-deploy}" --stage "$stage" --yes "$@"
