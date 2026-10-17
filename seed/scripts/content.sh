#!/usr/bin/env bash
# Puts seed/build/content.json in place, building it only when its inputs
# changed. The build reads the pinned snapshots with build_content.py, which
# takes a few minutes; its output is cached in R2 under a key derived from
# every input (the manifest with the snapshot checksums, the build scripts, the
# lemma list, the form tags and the Python requirements), so a later run with the same inputs
# downloads the result instead.
#
#   SEED_BUCKET=rooted-ru-seed seed/scripts/content.sh [--publish]
#
# --publish (used on pull requests) uploads any newly pinned snapshot to R2
# before building; without it the snapshots are only pulled. --cached-only
# never builds: it fails instead of pulling the multi-GB snapshots, for
# machines that should only download the finished content.json.
#
# Needs SEED_BUCKET and Cloudflare credentials for R2. On a cache miss it also
# needs the Python requirements, which it installs itself on CI.
set -euo pipefail

seed="$(cd "$(dirname "$0")/.." && pwd)"
: "${SEED_BUCKET:?set SEED_BUCKET to the R2 bucket that holds seed snapshots}"

key=$(cd "$seed" && cat sources.json scripts/build_content.py scripts/build_lemma_frequency.py requirements.txt data/lemma-frequency.tsv data/form-tags.tsv data/corrections.tsv | sha256sum | cut -c1-32)
snapshots=pull
cached_only=
case "${1:-}" in
--publish) snapshots=publish ;;
--cached-only) cached_only=1 ;;
esac

object="$SEED_BUCKET/build/content/$key.json.gz"
out="$seed/build/content.json"
mkdir -p "$seed/build"

wrangler() {
	pnpm --filter @rooted-ru/seed exec wrangler r2 object "$@" --remote
}

if wrangler get "$object" --file "$out.gz" 2>/dev/null; then
	gunzip -f "$out.gz"
	echo "content.json $key: reused from R2"
	exit 0
fi

if [ -n "$cached_only" ]; then
	echo "content.json $key is not in the R2 cache yet. Run the Seed workflow (or seed/scripts/content.sh on a machine with disk to spare) first." >&2
	exit 1
fi
echo "content.json $key: not in R2, building"
if [ -n "${CI:-}" ]; then
	python3 -m pip install --quiet -r "$seed/requirements.txt"
fi
python3 "$seed/scripts/fetch.py" "$snapshots"
python3 "$seed/scripts/build_content.py"
gzip -n -k -f "$out"
wrangler put "$object" --file "$out.gz" --content-type application/gzip
rm -f "$out.gz"
