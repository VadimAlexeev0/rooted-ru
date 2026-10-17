#!/bin/sh
# Runs one SQL statement on the dev D1 and prints the rows, pipe-separated.
#   scripts/qa/d1.sh "select count(*) from word"
# Reads CLOUDFLARE_ACCOUNT_ID from packages/infra/.env.dev.local.
root="$(cd "$(dirname "$0")/../.." && pwd)"
CLOUDFLARE_ACCOUNT_ID=$(awk -F= '/^CLOUDFLARE_ACCOUNT_ID/{print $2}' "$root/packages/infra/.env.dev.local")
export CLOUDFLARE_ACCOUNT_ID
"$root/seed/node_modules/.bin/wrangler" d1 execute rooted-ru-database-dev-a5xfhc5wvo3rckwm --remote --json --command "$1" 2>&1 | python3 -c "
import json,sys;t=sys.stdin.read();i=t.find('[')
try: d=json.loads(t[i:])
except Exception: print(t[-800:]); sys.exit(1)
for s in d:
  for r in s['results']: print(*r.values(), sep=' | ')"
