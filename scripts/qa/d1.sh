#!/bin/sh
# Runs one SQL statement on a stage's D1 (dev unless STAGE is set) and prints
# the rows, pipe-separated.
#   scripts/qa/d1.sh "select count(*) from word"
#   STAGE=prod scripts/qa/d1.sh "select id, status from ai_run"
# Reads CLOUDFLARE_ACCOUNT_ID from packages/infra/.env.<stage>.local.
root="$(cd "$(dirname "$0")/../.." && pwd)"
stage="${STAGE:-dev}"
CLOUDFLARE_ACCOUNT_ID=$(awk -F= '/^CLOUDFLARE_ACCOUNT_ID/{print $2}' "$root/packages/infra/.env.$stage.local")
export CLOUDFLARE_ACCOUNT_ID
wrangler="$root/seed/node_modules/.bin/wrangler"
# The stage's database by name prefix: its suffix changes when it is replaced.
database=$("$wrangler" d1 list --json 2>/dev/null | python3 -c "
import json, re, sys
text = sys.stdin.read()
# The array starts a line; a notice before it can hold a '['.
start = re.search(r'^\[', text, re.M)
names = [d['name'] for d in json.loads(text[start.start() if start else 0:])
         if d['name'].startswith('rooted-ru-database-$stage-')]
if len(names) != 1:
    sys.exit(f'expected one $stage database, found {names}')
print(names[0])") || exit 1
"$wrangler" d1 execute "$database" --remote --json --command "$1" 2>&1 | python3 -c "
import json,re,sys;t=sys.stdin.read();m=re.search(r'^\[',t,re.M)
try: d=json.loads(t[m.start() if m else 0:])
except Exception: print(t[-800:]); sys.exit(1)
for s in d:
  for r in s['results']: print(*r.values(), sep=' | ')"
