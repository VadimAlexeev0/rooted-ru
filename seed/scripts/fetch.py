"""Fetch, pin and verify the seed inputs listed in seed/sources.json.

Upstream files (kaikki.org, Tatoeba, Wikimedia dumps) are replaced every week
or so, so a URL plus checksum stops working within days. Instead we pin a
snapshot: download it once, record its SHA-256 in sources.json, and keep the
file in our own R2 bucket. Everyone else pulls that exact snapshot.

Commands:
    pin [ID ...]     Download from upstream, transform, record sha256/bytes/date.
                     With --upload, also put the snapshot in R2.
    publish [ID ...] Upload any pinned snapshot that R2 doesn't have yet, rebuilding
                     it from upstream if needed (it must match the pinned checksum).
    pull [ID ...]    Get pinned snapshots from R2 into seed/.cache and verify them.
    verify [ID ...]  Check the files in seed/.cache against sources.json.

R2 access goes through wrangler. Set SEED_BUCKET to the bucket name, and
WRANGLER to override the command (default: "pnpm --filter @rooted-ru/seed exec
wrangler", the version pinned in seed/package.json).

Standard library only, so it runs with any Python 3.11+:
    python3 seed/scripts/fetch.py pull
"""

import argparse
import bz2
import csv
import datetime
import gzip
import hashlib
import io
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path
from xml.etree import ElementTree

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


def gzip_writer(dest: Path):
	"""A gzip text writer whose bytes depend only on what is written.

	gzip.open() stamps the file name and modification time into the header,
	which would give the same content a different checksum on every run.
	"""
	raw = dest.open("wb")
	gz = gzip.GzipFile(filename="", mode="wb", fileobj=raw, compresslevel=9, mtime=0)
	return raw, io.TextIOWrapper(gz, encoding="utf-8", newline="\n")


def filter_lang_ru(src: Path, dest: Path) -> None:
	"""Keep only Russian entries from the all-languages wiktextract dump."""
	kept = 0
	raw, out = gzip_writer(dest)
	with gzip.open(src, "rt", encoding="utf-8") as lines, raw, out:
		for line in lines:
			# Cheap pre-check before parsing: almost every line is another language.
			if '"lang_code": "ru"' not in line and '"lang_code":"ru"' not in line:
				continue
			if json.loads(line).get("lang_code") == "ru":
				out.write(line)
				kept += 1
	print(f"  kept {kept} Russian entries", file=sys.stderr)


# A top-level language section header such as "= {{-ru-}} =".
LANG_HEADER = re.compile(r"^=\s*\{\{-([a-z-]+)-\}\}\s*=\s*$", re.MULTILINE)
ROOT_FAMILY_TEMPLATE = "Шаблон:родств:"


def russian_section(text: str) -> str | None:
	"""The Russian-language section of a ru.wiktionary page, if it has one."""
	headers = list(LANG_HEADER.finditer(text))
	for i, header in enumerate(headers):
		if header.group(1) == "ru":
			end = headers[i + 1].start() if i + 1 < len(headers) else len(text)
			return text[header.start() : end]
	return None


def filter_ru_pages(src: Path, dest: Path) -> None:
	"""Cut the ru.wiktionary dump down to what the seed reads.

	Keeps the Russian section of each main-namespace page (morpheme breakdown,
	related words) and the root-family templates (Шаблон:родств:…), as JSON
	lines of {title, ns, text} in dump order. The full dump is over R2's
	single-upload limit and mostly other languages.
	"""
	kept = 0
	ns_tag = None
	raw, out = gzip_writer(dest)
	with bz2.open(src) as xml, raw, out:
		for _event, el in ElementTree.iterparse(xml, events=("end",)):
			if not el.tag.endswith("}page"):
				continue
			if ns_tag is None:
				ns_tag = el.tag[: -len("page")]
			title = el.findtext(f"{ns_tag}title") or ""
			ns = int(el.findtext(f"{ns_tag}ns") or "0")
			text = el.findtext(f"{ns_tag}revision/{ns_tag}text") or ""
			el.clear()
			if ns == 0:
				text = russian_section(text)
			elif not (ns == 10 and title.startswith(ROOT_FAMILY_TEMPLATE)):
				text = None
			if text is None:
				continue
			out.write(json.dumps({"ns": ns, "text": text, "title": title}, ensure_ascii=False) + "\n")
			kept += 1
	print(f"  kept {kept} pages", file=sys.stderr)


OPENRUSSIAN_FILES = ("nouns", "verbs", "adjectives", "others")


def openrussian_jsonl(src: Path, dest: Path) -> None:
	"""The four OpenRussian CSVs from a GitHub tarball, as JSON lines.

	Each line is one CSV row as an object, plus `kind` (the file) and `rank`
	(its row number: the files are in OpenRussian's frequency order, with
	unranked words at the end). Codeload tarballs aren't byte-stable, so the
	pinned snapshot is this re-encoding of their contents.
	"""
	kept = 0
	raw, out = gzip_writer(dest)
	with tarfile.open(src, "r:gz") as tar, raw, out:
		members = {Path(m.name).stem: m for m in tar.getmembers() if m.name.endswith(".csv")}
		for kind in OPENRUSSIAN_FILES:
			with tar.extractfile(members[kind]) as f:
				rows = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8", newline=""), delimiter="\t")
				for rank, row in enumerate(rows, start=1):
					# A few rows have stray extra columns, which DictReader keys as None.
					fields = {k: v for k, v in row.items() if k is not None}
					out.write(json.dumps({"kind": kind, "rank": rank, **fields}, ensure_ascii=False, sort_keys=True) + "\n")
					kept += 1
	print(f"  kept {kept} rows", file=sys.stderr)


TRANSFORMS = {"filter-lang-ru": filter_lang_ru, "filter-ru-pages": filter_ru_pages, "openrussian-jsonl": openrussian_jsonl}


def snapshot_key(source: dict) -> str:
	return f"seed/{source['id']}/{source['retrieved']}/{source['file']}"


def wrangler(*args: str, check: bool = True) -> bool:
	bucket = os.environ.get("SEED_BUCKET")
	if not bucket:
		sys.exit("set SEED_BUCKET to the R2 bucket that holds seed snapshots")
	cmd = [*shlex.split(os.environ.get("WRANGLER", "pnpm --filter @rooted-ru/seed exec wrangler")), "r2", "object", *args, "--remote"]
	cmd = [a.replace("{bucket}", bucket) for a in cmd]
	return subprocess.run(cmd, check=check).returncode == 0


def produce(source: dict, dest: Path) -> None:
	"""Download a source from upstream and apply its transform into dest."""
	with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
		raw = Path(tmp) / "upstream"
		download(source["upstream"], raw)
		if source["transform"]:
			TRANSFORMS[source["transform"]](raw, dest)
		else:
			raw.replace(dest)


def pin(sources: list[dict], upload: bool) -> None:
	CACHE.mkdir(exist_ok=True)
	for s in sources:
		print(f"{s['id']}", file=sys.stderr)
		dest = CACHE / s["file"]
		produce(s, dest)
		s["sha256"] = sha256(dest)
		s["bytes"] = dest.stat().st_size
		s["retrieved"] = datetime.date.today().isoformat()
		s["snapshot"] = snapshot_key(s)
		print(f"  {s['bytes']} bytes, sha256 {s['sha256']}", file=sys.stderr)
		if upload:
			wrangler("put", f"{{bucket}}/{s['snapshot']}", "--file", str(dest))


def publish(sources: list[dict]) -> None:
	"""Make sure every pinned snapshot is in R2.

	A snapshot that is missing from R2 is rebuilt from upstream and uploaded,
	but only if it reproduces the pinned checksum exactly. Upstream files are
	replaced every week or so, so this works for a fresh pin; after that, an
	upstream change means re-pinning (and committing the new sources.json).
	"""
	CACHE.mkdir(exist_ok=True)
	drifted = []
	for s in sources:
		if not s["snapshot"]:
			sys.exit(f"{s['id']}: not pinned; run `pin` and commit sources.json first")
		dest = CACHE / s["file"]
		if wrangler("get", f"{{bucket}}/{s['snapshot']}", "--file", str(dest), check=False) and sha256(dest) == s["sha256"]:
			print(f"{s['id']}: in R2", file=sys.stderr)
			continue
		if not (dest.exists() and sha256(dest) == s["sha256"]):
			print(f"{s['id']}: not in R2, rebuilding from upstream", file=sys.stderr)
			produce(s, dest)
		got = sha256(dest)
		if got != s["sha256"]:
			print(f"{s['id']}: upstream changed since the pin (now {dest.stat().st_size} bytes, sha256 {got})", file=sys.stderr)
			drifted.append(s["id"])
			continue
		wrangler("put", f"{{bucket}}/{s['snapshot']}", "--file", str(dest))
		print(f"{s['id']}: uploaded", file=sys.stderr)
	if drifted:
		sys.exit(f"re-pin these sources and commit sources.json: {', '.join(drifted)}")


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
	for name in ("pull", "verify", "publish"):
		sub.add_parser(name).add_argument("ids", nargs="*")
	args = parser.parse_args()

	manifest = load()
	sources = select(manifest, args.ids)
	if args.command == "pin":
		pin(sources, args.upload)
		save(manifest)
	elif args.command == "pull":
		pull(sources)
	elif args.command == "publish":
		publish(sources)
	else:
		verify(sources)


if __name__ == "__main__":
	main()
