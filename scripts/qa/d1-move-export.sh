#!/bin/sh
# Exports a stage's database for a move to a new location (alchemy.run.ts,
# MOVING): a full backup in ~/rooted-ru-backups, and the rows alone in
# packages/infra/.moves/<stage>.sql, which the next deploy imports into the
# new database after its migrations.
#   scripts/qa/d1-move-export.sh dev [database]
# The database defaults to the stage's only one; name it when a failed move
# left a second.
# A raw export can't be imported as it is: its tables come in alphabetical
# order, and D1 refuses a row whose foreign key names a table not made yet
# (account before user). Here the rows come parent tables first.
set -eu
root="$(cd "$(dirname "$0")/../.." && pwd)"
stage="${1:?usage: d1-move-export.sh <dev|prod> [database]}"
CLOUDFLARE_ACCOUNT_ID=$(awk -F= '/^CLOUDFLARE_ACCOUNT_ID/{print $2}' "$root/packages/infra/.env.$stage.local")
export CLOUDFLARE_ACCOUNT_ID
wrangler="$root/seed/node_modules/.bin/wrangler"

# The stage's one database, by name prefix (the seed tools do the same).
database=${2:-}
[ -n "$database" ] || database=$("$wrangler" d1 list --json 2>/dev/null | python3 -c "
import json, re, sys
text = sys.stdin.read()
# The array starts a line; a notice before it can hold a '['.
start = re.search(r'^\[', text, re.M)
names = [d['name'] for d in json.loads(text[start.start() if start else 0:])
         if d['name'].startswith('rooted-ru-database-$stage-')]
if len(names) != 1:
    sys.exit(f'expected one $stage database, found {names}')
print(names[0])")

mkdir -p "$HOME/rooted-ru-backups" "$root/packages/infra/.moves"
backup="$HOME/rooted-ru-backups/$database-$(date +%Y%m%d-%H%M%S).sql"
"$wrangler" d1 export "$database" --remote --output "$backup" >/dev/null
echo "Backup of $database: $backup"

python3 - "$backup" "$root/packages/infra/.moves/$stage.sql" <<'EOF'
import re
import sys

source, target = sys.argv[1], sys.argv[2]
with open(source, encoding="utf-8") as f:
    lines = f.read().split("\n")

# Splits the dump into one block per table (its CREATE TABLE, then its
# rows) and the tail (sequence counters, indexes). A quote count tracks
# whether a line ends inside a string, so a value can't start a block.
tables, order, tail = {}, [], []
current, creating, inside = None, False, False
for line in lines:
    if not inside and line.startswith("CREATE TABLE"):
        current = re.search(r'[`"]([^`"]+)[`"]', line).group(1)
        tables[current] = {"create": [line], "rows": []}
        order.append(current)
        creating = not line.endswith(");")
    elif not inside and (
        line.startswith("DELETE FROM sqlite_sequence")
        or line.startswith("CREATE INDEX")
        or line.startswith("CREATE UNIQUE INDEX")
    ):
        current = None
        tail.append(line)
    elif current and creating:
        tables[current]["create"].append(line)
        # A column added later closes the statement: ", `x` text);".
        creating = not line.endswith(");")
    elif current:
        tables[current]["rows"].append(line)
    else:
        tail.append(line)
    inside ^= line.count("'") % 2 == 1

def parents(name):
    create = "\n".join(tables[name]["create"])
    return [p for p in re.findall(r"REFERENCES `([^`]+)`", create) if p != name]

placed, sorted_tables = set(), []
def place(name):
    if name in placed:
        return
    placed.add(name)
    for parent in parents(name):
        place(parent)
    sorted_tables.append(name)
for name in order:
    place(name)

def statements(rows):
    pending, quoted = [], False
    for line in rows:
        pending.append(line)
        quoted ^= line.count("'") % 2 == 1
        if not quoted and line.endswith(");"):
            yield "\n".join(pending)
            pending = []
    if any(pending):
        yield "\n".join(pending)

# D1 refuses a statement over 100 KB, but a row can hold more (a long AI
# response, saved through bound parameters). Such a row goes in with its
# long values empty, and they are appended in chunks.
LIMIT = 90_000
CHUNK = 20_000  # characters: at most 80 KB of UTF-8

def split(statement):
    head, _, rest = statement.partition(" VALUES(")
    table = re.match(r'INSERT INTO "([^"]+)"', head).group(1)
    columns = re.findall(r'"([^"]+)"', head[head.index("(") :])
    body, values, start, quoted = rest[: -len(");")], [], 0, False
    for at, char in enumerate(body):
        if char == "'":
            quoted = not quoted
        elif char == "," and not quoted:
            values.append(body[start:at])
            start = at + 1
    values.append(body[start:])
    if len(values) != len(columns):
        sys.exit(f"{table}: can't split a long row into its values")
    key = dict(zip(columns, values)).get("id")
    if key is None:
        sys.exit(f"{table}: a long row without an id")
    long = [i for i, v in enumerate(values) if len(v) > CHUNK]
    if not all(values[i].startswith("'") and values[i].endswith("'") for i in long):
        sys.exit(f"{table}: a long value that isn't text")
    short = ["''" if i in long else v for i, v in enumerate(values)]
    names = ",".join(f'"{c}"' for c in columns)
    out = [f'INSERT INTO "{table}" ({names}) VALUES({",".join(short)});']
    for i in long:
        text, at = values[i][1:-1], 0
        while at < len(text):
            end = min(at + CHUNK, len(text))
            # A doubled quote stays in one chunk.
            if text[at:end].count("'") % 2 == 1:
                end -= 1
            column = columns[i]
            out.append(
                f'UPDATE "{table}" SET "{column}" = "{column}" || '
                f"'{text[at:end]}' WHERE \"id\" = {key};"
            )
            at = end
    return out

# The new database keeps its own migration history.
skip = {"__alchemy_migrations"}
counters = [l for l in tail if l.startswith(("DELETE FROM sqlite_sequence", 'INSERT INTO "sqlite_sequence"'))]
with open(target, "w", encoding="utf-8") as out:
    out.write("PRAGMA defer_foreign_keys=TRUE;\n")
    for name in sorted_tables:
        if name in skip:
            continue
        count = split_rows = 0
        for statement in statements(tables[name]["rows"]):
            count += 1
            if len(statement.encode()) > LIMIT:
                split_rows += 1
                out.write("\n".join(split(statement)) + "\n")
            else:
                out.write(statement + "\n")
        print(f"{name}: {count}" + (f" ({split_rows} split)" if split_rows else ""))
    out.write("\n".join(counters) + "\n")

# Every row of the export must be in the file, each under its own table.
for name in order:
    if name in skip:
        continue
    expected = sum(1 for l in lines if l.startswith(f'INSERT INTO "{name}" '))
    got = sum(1 for r in tables[name]["rows"] if r.startswith("INSERT INTO"))
    if expected != got:
        sys.exit(f"{name}: {got} rows placed, {expected} in the export")
print(f"Rows for the move: {target}")
EOF
