#!/usr/bin/env bash
# Loads the content seed into a stage's D1 from this machine, without CI.
# Only the finished content.json is downloaded from the R2 build cache (one
# compressed file); the multi-GB source snapshots are never pulled, and the
# script stops if the cache doesn't have this commit's build.
#
#   seed/scripts/load-stage.sh dev            # dev content is auto-approved
#   seed/scripts/load-stage.sh prod           # prod content waits for editors
#   seed/scripts/load-stage.sh prod --approve # approve prod content too
#
# Reads Cloudflare credentials from packages/infra/.env.<stage>.local.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
stage="${1:?usage: load-stage.sh <dev|prod> [--approve]}"
approve=
if [ "$stage" = "dev" ] || [ "${2:-}" = "--approve" ]; then
	approve=--approve
fi
file="$root/packages/infra/.env.$stage.local"
if [ ! -f "$file" ]; then
	echo "Missing $file (docs/setup.md)." >&2
	exit 1
fi
set -a
# shellcheck disable=SC1090
. "$file"
set +a
: "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID in $file}"
: "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN in $file (the load uses the D1 API)}"
export SEED_BUCKET=rooted-ru-seed
cd "$root"
seed/scripts/content.sh --cached-only
pnpm --filter @rooted-ru/seed sql $approve
pnpm --filter @rooted-ru/seed load --database "rooted-ru-database-$stage-"
rm -f seed/build/content.json seed/build/seed.sql
echo "Seeded $stage${approve:+ (approved)}."
