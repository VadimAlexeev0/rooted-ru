"""Fetch, pin and verify the seed inputs listed in seed/sources.json.

Upstream files (kaikki.org, Tatoeba, Wikimedia dumps) are replaced every week
or so, so a URL plus checksum stops working within days. Instead we pin a
snapshot: download it once, record its SHA-256 in sources.json, and keep the
file in our own R2 bucket. Everyone else pulls that exact snapshot.

Commands:
    pin [ID ...]     Download from upstream, transform, record sha256/bytes/date.
                     With --upload, also put the snapshot in R2.
    pull [ID ...]    Get pinned snapshots from R2 into seed/.cache and verify them.
    verify [ID ...]  Check the files in seed/.cache against sources.json.

R2 access goes through wrangler. Set SEED_BUCKET to the bucket name, and
WRANGLER to override the command (default: "pnpm exec wrangler").

Standard library only, so it runs with any Python 3.11+:
    python3 seed/scripts/fetch.py pull
"""

import argparse
import datetime
import gzip
import hashlib
import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

SEED = Path(__file__).resolve().parent.parent
MANIFEST = SEED / "sources.json"
CACHE = SEED / ".cache"
CHUNK = 1 << 20


def load() -> dict:
	return json.loads(MANIFEST.read_text(encoding="utf-8"))


def save(manifest: dict) -> None:
	MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent="\t") + "\n", encoding="utf-8")


def select(manifest: dict, ids: list[str]) -> list[dict]:
	sources = manifest["sources"]
	if not ids:
		return sources
	known = {s["id"]: s for s in sources}
	unknown = [i for i in ids if i not in known]
	if unknown:
		sys.exit(f"unknown source id: {', '.join(unknown)}")
	return [known[i] for i in ids]


def sha256(path: Path) -> str:
	h = hashlib.sha256()
	with path.open("rb") as f:
		while chunk := f.read(CHUNK):
			h.update(chunk)
	return h.hexdigest()


def download(url: str, dest: Path) -> None:
	print(f"  downloading {url}", file=sys.stderr)
	req = urllib.request.Request(url, headers={"User-Agent": "rooted-ru-seed/1 (https://rootedrussian.com)"})
	with urllib.request.urlopen(req) as res, dest.open("wb") as out:
		shutil.copyfileobj(res, out, CHUNK)


def filter_lang_ru(src: Path, dest: Path) -> None:
	"""Keep only Russian entries from the all-languages wiktextract dump."""
	kept = 0
	with gzip.open(src, "rt", encoding="utf-8") as lines, gzip.open(dest, "wt", encoding="utf-8", compresslevel=9) as out:
		for line in lines:
			# Cheap pre-check before parsing: almost every line is another language.
			if '"lang_code": "ru"' not in line and '"lang_code":"ru"' not in line:
				continue
			if json.loads(line).get("lang_code") == "ru":
				out.write(line)
				kept += 1
	print(f"  kept {kept} Russian entries", file=sys.stderr)


TRANSFORMS = {"filter-lang-ru": filter_lang_ru}


def snapshot_key(source: dict) -> str:
	return f"seed/{source['id']}/{source['retrieved']}/{source['file']}"


def wrangler(*args: str) -> None:
	bucket = os.environ.get("SEED_BUCKET")
	if not bucket:
		sys.exit("set SEED_BUCKET to the R2 bucket that holds seed snapshots")
	cmd = [*shlex.split(os.environ.get("WRANGLER", "pnpm exec wrangler")), "r2", "object", *args, "--remote"]
	cmd = [a.replace("{bucket}", bucket) for a in cmd]
	subprocess.run(cmd, check=True)


def pin(sources: list[dict], upload: bool) -> None:
	CACHE.mkdir(exist_ok=True)
	for s in sources:
		print(f"{s['id']}", file=sys.stderr)
		dest = CACHE / s["file"]
		with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
			raw = Path(tmp) / "upstream"
			download(s["upstream"], raw)
			if s["transform"]:
				TRANSFORMS[s["transform"]](raw, dest)
			else:
				raw.replace(dest)
		s["sha256"] = sha256(dest)
		s["bytes"] = dest.stat().st_size
		s["retrieved"] = datetime.date.today().isoformat()
		s["snapshot"] = snapshot_key(s)
		print(f"  {s['bytes']} bytes, sha256 {s['sha256']}", file=sys.stderr)
		if upload:
			wrangler("put", f"{{bucket}}/{s['snapshot']}", "--file", str(dest))


def pull(sources: list[dict]) -> None:
	CACHE.mkdir(exist_ok=True)
	for s in sources:
		if not s["snapshot"]:
			print(f"{s['id']}: not pinned yet, skipping", file=sys.stderr)
			continue
		dest = CACHE / s["file"]
		if dest.exists() and sha256(dest) == s["sha256"]:
			print(f"{s['id']}: cached", file=sys.stderr)
			continue
		print(f"{s['id']}: pulling {s['snapshot']}", file=sys.stderr)
		wrangler("get", f"{{bucket}}/{s['snapshot']}", "--file", str(dest))
	verify(sources)


def verify(sources: list[dict]) -> None:
	bad = []
	for s in sources:
		dest = CACHE / s["file"]
		if not s["sha256"]:
			status = "not pinned"
		elif not dest.exists():
			status, bad = "missing", [*bad, s["id"]]
		elif sha256(dest) != s["sha256"]:
			status, bad = "CHECKSUM MISMATCH", [*bad, s["id"]]
		else:
			status = "ok"
		print(f"{s['id']}: {status}", file=sys.stderr)
	if bad:
		sys.exit(1)


def main() -> None:
	parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
	sub = parser.add_subparsers(dest="command", required=True)
	p_pin = sub.add_parser("pin")
	p_pin.add_argument("ids", nargs="*")
	p_pin.add_argument("--upload", action="store_true", help="put each pinned snapshot in R2")
	for name in ("pull", "verify"):
		sub.add_parser(name).add_argument("ids", nargs="*")
	args = parser.parse_args()

	manifest = load()
	sources = select(manifest, args.ids)
	if args.command == "pin":
		pin(sources, args.upload)
		save(manifest)
	elif args.command == "pull":
		pull(sources)
	else:
		verify(sources)


if __name__ == "__main__":
	main()
