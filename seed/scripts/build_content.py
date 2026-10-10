"""Build seed/build/content.json from the pinned snapshots.

Reads seed/data/lemma-frequency.tsv and the snapshots in seed/.cache (get
them with `fetch.py pull`), and writes one JSON document with the words,
senses, forms, relations, roots, sentences, tags and collections to import.
packages/seed turns it into SQL for D1.

The frequency list decides what gets in, never Wiktionary: the top N lemmas
(default 5,000), plus the aspect partners of those verbs when they are in the
list too. Output is deterministic for the same snapshots and package versions.

Usage:
    uv run --with-requirements seed/requirements.txt seed/scripts/build_content.py [--words 5000]
"""

import argparse
import bz2
import csv
import gzip
import json
import re
import sys
import tarfile
import unicodedata
from collections import defaultdict
from pathlib import Path

import pymorphy3

SEED = Path(__file__).resolve().parent.parent
CACHE = SEED / ".cache"
OUT = SEED / "build" / "content.json"
LEMMAS = SEED / "data" / "lemma-frequency.tsv"

STRESS = "́"
GRAVE = "̀"
CYRILLIC_WORD = re.compile(r"[а-яёА-ЯЁ]+(?:-[а-яёА-ЯЁ]+)*")

# English Wiktionary part of speech → ours, and which frequency-list parts of
# speech (from pymorphy3) each may match. "det" covers этот, мой, какой, which
# pymorphy3 calls adjectives or pronouns.
POS = {
	"adj": ("adj", {"adj"}),
	"adv": ("adv", {"adv", "pred"}),
	"conj": ("conj", {"conj"}),
	"det": ("pron", {"adj", "pron"}),
	"intj": ("intj", {"intj"}),
	"name": ("noun", {"noun"}),
	"noun": ("noun", {"noun"}),
	"num": ("num", {"num"}),
	"particle": ("part", {"part"}),
	"phrase": ("phrase", set()),
	"prep": ("prep", {"prep"}),
	"pron": ("pron", {"pron", "noun"}),
	"verb": ("verb", {"verb"}),
}
# pymorphy3 tags → the coarse POS used in lemma-frequency.tsv.
MORPH_POS = {
	"NOUN": "noun",
	"ADJF": "adj",
	"ADJS": "adj",
	"COMP": "adj",
	"VERB": "verb",
	"INFN": "verb",
	"PRTF": "verb",
	"PRTS": "verb",
	"GRND": "verb",
	"NUMR": "num",
	"ADVB": "adv",
	"NPRO": "pron",
	"PRED": "pred",
	"PREP": "prep",
	"CONJ": "conj",
	"PRCL": "part",
	"INTJ": "intj",
}

# Senses with these tags are dropped (docs/seed-sources.md §6).
DROP_SENSE_TAGS = {"archaic", "obsolete", "dated", "dialectal", "rare", "regional", "nonstandard", "misspelling"}
# Usage labels worth showing next to a gloss.
SENSE_LABELS = {
	"colloquial",
	"informal",
	"slang",
	"vulgar",
	"derogatory",
	"offensive",
	"formal",
	"literary",
	"poetic",
	"humorous",
	"ironic",
	"figuratively",
	"euphemistic",
	"endearing",
	"childish",
	"diminutive",
	"augmentative",
	"pejorative",
	"transitive",
	"intransitive",
	"impersonal",
	"in-plural",
	"historical",
	"technical",
	"proscribed",
}
# Form tags that are table metadata or spellings we don't show.
SKIP_FORM_TAGS = {
	"canonical",
	"romanization",
	"table-tags",
	"inflection-template",
	"class",
	"dated",
	"archaic",
	"alternative",
	"rare",
	"obsolete",
}
# Head-line forms (no table) that are inflections rather than related words.
HEAD_FORM_TAGS = {"comparative", "superlative", "short-form"}
GENDERS = {"masculine", "feminine", "neuter"}
MAX_SENSES = 8
MAX_FORMS = 80
MAX_WIKI_EXAMPLES = 3
MAX_SENTENCES = 5
SENTENCE_TOKENS = (3, 10)
HOLD_PROPER_SHARE = 0.5
# A draft Explore set needs this many imported words.
COLLECTION_MIN_WORDS = 6
COLLECTION_MAX_WORDS = 40
CONTENT_POS = {"noun", "verb", "adj", "adv"}


def strip_stress(text: str) -> str:
	text = text.replace("ѐ", "е").replace("ѝ", "и").replace("Ѐ", "Е").replace("Ѝ", "И")
	return text.replace(STRESS, "").replace(GRAVE, "")


def key(text: str) -> str:
	"""Same as russianKey in @rooted-ru/content: no stress, ё as е, letters only."""
	text = strip_stress(text).lower().replace("ё", "е")
	return re.sub(r"[^а-я0-9]", "", text)


def nfc(text: str) -> str:
	# Wiktionary text is NFC already except for the combining stress mark, but
	# some pages carry decomposed й/ё. Compose them, then keep U+0301 separate.
	return unicodedata.normalize("NFC", text)


def squash(text: str) -> str:
	"""Collapse whitespace, including the odd newline in source text."""
	return " ".join(text.split())


def apply_stress(plain: str, stressed: str) -> str:
	if strip_stress(stressed).lower() != plain.lower():
		return plain
	out, i = [], 0
	for ch in stressed:
		if ch in (STRESS, GRAVE):
			out.append(ch)
		else:
			out.append(plain[i])
			i += 1
	return "".join(out)


def log(msg: str) -> None:
	print(msg, file=sys.stderr)


# ---------------------------------------------------------------------------
# Frequency list


def load_lemmas() -> list[dict]:
	rows = []
	with LEMMAS.open(encoding="utf-8") as f:
		lines = (line for line in f if not line.startswith("#"))
		for row in csv.DictReader(lines, delimiter="\t"):
			rows.append(
				{
					"forms": int(row["forms"]),
					"key": key(row["lemma"]),
					"lemma": row["lemma"],
					"pos": row["pos"],
					"proper_share": float(row["proper_share"]),
					"rank": int(row["rank"]),
					"zipf": float(row["zipf"]),
				}
			)
	return rows


# ---------------------------------------------------------------------------
# English Wiktionary


def canonical(entry: dict) -> tuple[str, set[str]]:
	for form in entry.get("forms", []):
		if "canonical" in form.get("tags", []):
			return nfc(form["form"]), set(form["tags"])
	return nfc(entry["word"]), set()


def usable_senses(entry: dict) -> list[dict]:
	senses = []
	for sense in entry.get("senses", []):
		tags = set(sense.get("tags", []))
		# "archaic, standard" marks an old stress that is still standard (судья́).
		if not sense.get("glosses") or (tags & DROP_SENSE_TAGS and "standard" not in tags):
			continue
		# Only a real form_of/alt_of link makes a sense an inflection or a
		# spelling variant; wiktextract also tags deverbal nouns (родитель,
		# стоимость) "form-of".
		if sense.get("form_of") or sense.get("alt_of"):
			continue
		senses.append(sense)
	return senses


def entry_forms(entry: dict) -> tuple[list[dict], dict[str, list[str]]]:
	"""Inflected forms, and head-line partners such as aspect pairs."""
	table, head, partners = [], [], defaultdict(list)
	for form in entry.get("forms", []):
		tags = form.get("tags", [])
		text = nfc(form.get("form", "")).strip()
		if not text or not CYRILLIC_WORD.search(text) or set(tags) & SKIP_FORM_TAGS:
			continue
		if form.get("source"):
			table.append((text, tags))
		elif {"perfective", "imperfective"} & set(tags) and entry["pos"] == "verb":
			partners["aspect_partner"].append(text)
		elif set(tags) & HEAD_FORM_TAGS:
			# "(по)но́вее" lists two comparatives; keep the plain one.
			head.append((re.sub(r"\([^)]*\)", "", text), tags))
	forms, seen = [], set()
	for text, tags in table + head:
		item = (text, tuple(sorted(tags)))
		if item in seen:
			continue
		seen.add(item)
		forms.append({"form": text, "tags": sorted(tags)})
	return forms[:MAX_FORMS], partners


def related_words(entry: dict) -> dict[str, list[str]]:
	out = defaultdict(list)
	for kind, field in (("derived", "derived"), ("related", "related"), ("synonym", "synonyms"), ("antonym", "antonyms")):
		items = list(entry.get(field, []))
		for sense in entry.get("senses", []):
			items += sense.get(field, []) if field in ("synonyms", "antonyms") else []
		for item in items:
			word = nfc(item.get("word", ""))
			if CYRILLIC_WORD.fullmatch(strip_stress(word)):
				out[kind].append(word)
	return out


def read_wiktionary(wanted_keys: set[str]) -> tuple[dict, dict]:
	"""Entries for the wanted lemma keys, and a form → stressed spellings map."""
	entries = defaultdict(list)
	stressed_forms: dict[str, set[str]] = defaultdict(set)
	with gzip.open(CACHE / "enwiktionary-ru.jsonl.gz", "rt", encoding="utf-8") as lines:
		for line in lines:
			entry = json.loads(line)
			for form in entry.get("forms", []):
				text = nfc(form.get("form", ""))
				tags = set(form.get("tags", []))
				if STRESS in text and " " not in text and not tags & {"romanization", "dated", "archaic"}:
					stressed_forms[strip_stress(text).lower()].add(text.lower())
			if entry.get("pos") in POS and key(entry["word"]) in wanted_keys:
				entries[key(entry["word"])].append(entry)
	return entries, stressed_forms


def build_word(entries: list[dict], lemma_row: dict) -> dict | None:
	"""Merge the Wiktionary entries that share one stressed lemma into a word."""
	first = entries[0]
	lemma, head_tags = canonical(first)
	pos = POS[first["pos"]][0]
	senses, examples, forms, partners, related, topics = [], [], [], defaultdict(list), defaultdict(list), set()
	ipa = None
	for entry in entries:
		entry_senses = usable_senses(entry)
		for sense in entry_senses:
			if len(senses) >= MAX_SENSES:
				break
			labels = sorted(set(sense.get("tags", [])) & SENSE_LABELS)
			position = len(senses)
			senses.append({"gloss": squash(sense["glosses"][-1]), "labels": labels})
			for example in sense.get("examples", []):
				text = squash(nfc(example.get("text", "")))
				english = squash(example.get("english") or example.get("translation") or "")
				if example.get("type") not in (None, "example") or not english or not CYRILLIC_WORD.search(text):
					continue
				if len(text) > 120 or len(english) > 160:
					continue
				examples.append({"en": english, "ru": text, "sense": position})
		if not forms:
			forms, entry_partners = entry_forms(entry)
		else:
			_, entry_partners = entry_forms(entry)
		for kind, words in entry_partners.items():
			partners[kind] += words
		for kind, words in related_words(entry).items():
			related[kind] += words
		for category in entry.get("categories", []):
			if category.startswith("ru:"):
				topics.add(category[3:])
		if ipa is None:
			ipa = next((s["ipa"] for s in entry.get("sounds", []) if s.get("ipa")), None)
	if not senses:
		return None
	# The canonical form doesn't always carry gender or aspect (стол); the
	# entry's categories do.
	for category in first.get("categories", []):
		for tag in ("masculine", "feminine", "neuter", "animate", "inanimate", "imperfective", "perfective"):
			if category in (f"Russian {tag} nouns", f"Russian {tag} verbs"):
				head_tags.add(tag)
	gender = next(iter(sorted(head_tags & GENDERS)), None)
	if len(head_tags & GENDERS) > 1:
		gender = "common"
	aspect = None
	if pos == "verb":
		has = head_tags & {"imperfective", "perfective"}
		aspect = "biaspectual" if len(has) == 2 else next(iter(has), None)
	animate = True if "animate" in head_tags else False if "inanimate" in head_tags else None
	if pos != "noun":
		animate = None
	held = "proper-noun" if lemma_row["proper_share"] >= HOLD_PROPER_SHARE or first["pos"] == "name" else None
	return {
		"animate": animate,
		"aspect": aspect,
		"bare": strip_stress(lemma),
		"examples": examples[:MAX_WIKI_EXAMPLES],
		"forms": forms,
		"frequencyRank": lemma_row["rank"],
		"gender": gender if pos == "noun" else None,
		"heldReason": held,
		"ipa": ipa,
		"key": f"{key(lemma)}|{pos}|{lemma}",
		"lemma": lemma,
		"pos": pos,
		"relations": {k: sorted(set(v)) for k, v in {**related, **partners}.items()},
		"senses": senses,
		"sourceRef": f"{first['word']}#{first['pos']}" + (f"-{first['etymology_number']}" if first.get("etymology_number") else ""),
		"topics": sorted(topics),
		"zipf": lemma_row["zipf"],
	}


def select_words(lemmas: list[dict], top: int) -> tuple[list[dict], dict]:
	by_key = defaultdict(list)
	for row in lemmas:
		by_key[row["key"]].append(row)
	wanted = {row["key"] for row in lemmas}
	log("reading English Wiktionary")
	entries, stressed_forms = read_wiktionary(wanted)

	def words_for(row: dict) -> list[dict]:
		usable = [e for e in entries.get(row["key"], []) if usable_senses(e) and (e["pos"] != "name" or row["proper_share"] >= HOLD_PROPER_SHARE)]
		candidates = [e for e in usable if row["pos"] in POS[e["pos"]][1]]
		if not candidates and row["pos"] not in {"noun", "verb"}:
			# pymorphy3 and Wiktionary often disagree on function words
			# (который: adj or pron; также: particle or adverb; можно: predicative
			# or adjective). The frequency is right either way, so take them.
			candidates = [e for e in usable if e["pos"] not in {"noun", "verb", "name"}]
		if not candidates and row["pos"] == "noun":
			# спасибо (intj), миллион (num) count as nouns for pymorphy3.
			candidates = [e for e in usable if e["pos"] in {"intj", "num"}]
		# Group by stressed lemma: same stress merges (лук: onion, bow), different
		# stress stays apart (за́мок, замо́к).
		groups: dict[str, list[dict]] = defaultdict(list)
		for entry in candidates:
			groups[canonical(entry)[0]].append(entry)
		out = []
		for group in groups.values():
			word = build_word(group, row)
			if word:
				out.append(word)
		return out

	words, seen_keys = [], set()

	def add(row: dict) -> list[dict]:
		added = []
		for word in words_for(row):
			if word["key"] not in seen_keys:
				seen_keys.add(word["key"])
				words.append(word)
				added.append(word)
		return added

	missing = 0
	for row in lemmas[:top]:
		if not add(row):
			missing += 1
	log(f"  {len(words)} words from the top {top} lemmas ({missing} lemmas had no usable entry)")

	# Aspect partners of included verbs come along when they're in the list.
	partners = 0
	for word in list(words):
		for partner in word["relations"].get("aspect_partner", []):
			for row in by_key.get(key(partner), []):
				if row["pos"] == "verb" and row["rank"] > top:
					partners += len(add(row))
	log(f"  {partners} aspect partners added from further down the list")
	return words, stressed_forms


def resolve_relations(words: list[dict]) -> None:
	"""Turn related-word spellings into links to imported words."""
	by_lemma = defaultdict(list)
	for word in words:
		by_lemma[key(word["lemma"])].append(word)
	for word in words:
		links = []
		for kind, spellings in sorted(word.pop("relations").items()):
			for spelling in spellings:
				for other in by_lemma.get(key(spelling), []):
					if other is word:
						continue
					if kind == "aspect_partner" and other["pos"] != "verb":
						continue
					links.append({"kind": kind, "word": other["key"]})
		word["relations"] = sorted({(l["kind"], l["word"]) for l in links})
		word["relations"] = [{"kind": k, "word": w} for k, w in word["relations"]]
	# Aspect pairs go both ways even when only one page lists the other.
	by_key = {w["key"]: w for w in words}
	for word in words:
		for link in word["relations"]:
			if link["kind"] == "aspect_partner":
				other = by_key[link["word"]]
				back = {"kind": "aspect_partner", "word": word["key"]}
				if back not in other["relations"]:
					other["relations"].append(back)
					other["relations"].sort(key=lambda l: (l["kind"], l["word"]))


# ---------------------------------------------------------------------------
# Russian Wiktionary roots

TEMPLATE = re.compile(r"\{\{([^{}|]+)\|([^{}]*)\}\}")
FAMILY_HEAD = re.compile(r"\{\{родств-блок1\|([^|\n}]*)")
FAMILY_LIST = re.compile(r"^\|\s*([а-яё-]+)\s*=(.*)$", re.MULTILINE)
SUPERSCRIPT = re.compile(r"[⁽⁾ʲʼ'’\s]")
FAMILY_FIELDS = {
	"существительные",
	"прилагательные",
	"глаголы",
	"наречия",
	"числительные",
	"умласк",
	"уничиж",
	"увелич",
	"превосх",
	"усилит",
	"предикативы",
	"местоимения",
}


def morphemes(text: str) -> list[str] | None:
	"""Roots from {{морфо-ru|вы-|ход|-∅|+∅}}: arguments with no affix dashes."""
	for match in TEMPLATE.finditer(text):
		if match.group(1).strip() != "морфо-ru":
			continue
		roots = []
		for arg in match.group(2).split("|"):
			arg = arg.strip()
			if not arg or "=" in arg or arg.startswith(("-", "+")) or arg.endswith("-"):
				continue
			root = strip_stress(arg).lower()
			if re.fullmatch(r"[а-яё]+", root):
				roots.append(root)
		return roots or None
	return None


def family_ref(text: str) -> str | None:
	match = re.search(r"\|\s*полн\s*=\s*([^|\n}]+)", text)
	return f"родств:{match.group(1).strip()}" if match else None


def clean_list(value: str) -> list[str]:
	value = re.sub(r"<!--.*?-->", "", value, flags=re.DOTALL)
	value = re.sub(r"<br\s*/?>|&#8226;|&#160;|•|\[\[|\]\]", ",", value)
	words = []
	for item in re.split(r"[,;]", value):
		item = item.strip()
		if CYRILLIC_WORD.fullmatch(item):
			words.append(item)
	return words


def read_roots(words: list[dict]) -> list[dict]:
	"""Root families from ru.wiktionary, linked to the imported content words."""
	content = {key(w["lemma"]): w for w in words if w["pos"] in CONTENT_POS}
	families: dict[str, dict] = {}
	page_roots: dict[str, tuple[list[str] | None, str | None]] = {}
	log("reading Russian Wiktionary")
	with gzip.open(CACHE / "ruwiktionary-ru-pages.jsonl.gz", "rt", encoding="utf-8") as lines:
		for line in lines:
			page = json.loads(line)
			title, text = page["title"], page["text"]
			if page["ns"] == 10:
				head = FAMILY_HEAD.search(text)
				if not head:
					continue
				alternants = []
				for part in head.group(1).split("/"):
					part = SUPERSCRIPT.sub("", strip_stress(part)).strip("-").lower()
					if re.fullmatch(r"[а-яё]+", part) and part not in alternants:
						alternants.append(part)
				if not alternants:
					continue
				members = set()
				for field, value in FAMILY_LIST.findall(text):
					if field in FAMILY_FIELDS:
						members.update(key(w) for w in clean_list(value))
				ref = title.removeprefix("Шаблон:")
				families[ref] = {"alternants": alternants, "members": members, "ref": ref}
			elif key(title) in content and key(title) not in page_roots:
				# A page can hold several homographs; the first section's
				# breakdown is the most common reading.
				page_roots[key(title)] = (morphemes(text), family_ref(text))

	alternant_index = defaultdict(list)
	for family in families.values():
		for alternant in family["alternants"]:
			alternant_index[alternant].append(family["ref"])
	member_index = defaultdict(list)
	for family in families.values():
		for member in family["members"]:
			member_index[member].append(family["ref"])

	roots: dict[str, dict] = {}
	linked = 0
	for word_key, word in sorted(content.items(), key=lambda kv: kv[1]["frequencyRank"]):
		found_roots, ref = page_roots.get(word_key, (None, None))
		refs = []
		# Trust the page's family link when it agrees with the page's own
		# breakdown or the family lists the word (стол points at стил otherwise).
		if ref and ref in families and (
			not found_roots
			or any(root in families[ref]["alternants"] for root in found_roots)
			or word_key in families[ref]["members"]
		):
			refs.append(ref)
		for root in found_roots or []:
			if any(root in families[r]["alternants"] for r in refs if r in families):
				continue
			matches = alternant_index.get(root, [])
			# Several families can share a spelling (ход, ход II); the one that
			# lists this word wins.
			if len(matches) > 1:
				matches = [r for r in matches if word_key in families[r]["members"]]
			if len(matches) == 1:
				refs.append(matches[0])
			elif not matches and not refs:
				refs.append(f"морфо:{root}")
				roots.setdefault(f"морфо:{root}", {"alternants": [root], "ref": f"морфо:{root}"})
		if not refs and len(member_index.get(word_key, [])) == 1:
			refs.append(member_index[word_key][0])
		for ref in refs:
			if ref in families:
				roots.setdefault(ref, {"alternants": families[ref]["alternants"], "ref": ref})
		word["roots"] = refs
		linked += bool(refs)
	log(f"  {linked} of {len(content)} content words linked to {len(roots)} roots")
	return sorted(roots.values(), key=lambda r: r["ref"])


# ---------------------------------------------------------------------------
# Tatoeba sentences


def read_tsv_bz2(path: Path):
	with bz2.open(path, "rt", encoding="utf-8", newline="") as f:
		for line in f:
			yield line.rstrip("\n").split("\t")


def read_sentences(words: list[dict], lemmas: list[dict], stressed_forms: dict) -> list[dict]:
	morph = pymorphy3.MorphAnalyzer()
	rank_of = {}
	for row in lemmas:
		rank_of.setdefault((row["key"], row["pos"]), row["rank"])
	word_index = defaultdict(list)
	for word in words:
		word_index[key(word["lemma"])].append(word)

	log("reading Tatoeba")
	english = {}
	for cols in read_tsv_bz2(CACHE / "tatoeba-eng-sentences-detailed.tsv.bz2"):
		english[int(cols[0])] = cols[2]
	russian = {}
	for cols in read_tsv_bz2(CACHE / "tatoeba-rus-sentences-detailed.tsv.bz2"):
		russian[int(cols[0])] = (cols[2], cols[3] if len(cols) > 3 else "")
	translation = {}
	with tarfile.open(CACHE / "tatoeba-links.tar.bz2", "r:bz2") as tar:
		member = next(m for m in tar.getmembers() if m.name.endswith("links.csv"))
		with tar.extractfile(member) as f:
			for raw in f:
				a, b = raw.decode().split("\t")
				ru, en = int(a), int(b)
				if ru in russian and en in english and (ru not in translation or en < translation[ru]):
					translation[ru] = en

	parse_cache: dict[str, tuple[str, str] | None] = {}

	def analyse(token: str):
		lower = token.lower()
		if lower not in parse_cache:
			parses = [p for p in morph.parse(lower) if p.tag.POS in MORPH_POS]
			parse_cache[lower] = (key(parses[0].normal_form), MORPH_POS[parses[0].tag.POS]) if parses else None
		return parse_cache[lower]

	candidates = defaultdict(list)
	for ru_id in sorted(translation):
		text, author = russian[ru_id]
		if len(text) > 90 or re.search(r"[A-Za-z0-9]", text):
			continue
		tokens = CYRILLIC_WORD.findall(text)
		if not SENTENCE_TOKENS[0] <= len(tokens) <= SENTENCE_TOKENS[1]:
			continue
		ranks, hits = [], []
		for position, token in enumerate(tokens):
			parsed = analyse(token)
			if not parsed:
				ranks.append(99_999)
				continue
			lemma_key, pos = parsed
			ranks.append(rank_of.get((lemma_key, pos), 99_999))
			matching = [w for w in word_index.get(lemma_key, []) if pos in POS_GROUPS[w["pos"]]]
			# за́мок and замо́к can't be told apart in unstressed text.
			if len(matching) == 1:
				hits.append((matching[0]["key"], position))
		max_rank = max(ranks)
		if max_rank > 20_000 or not hits:
			continue
		sentence = {"author": author, "maxRank": max_rank, "ref": f"tatoeba:{ru_id}-{translation[ru_id]}", "tokens": len(tokens)}
		for word_key, position in dict(hits).items():
			candidates[word_key].append((max_rank, len(tokens), ru_id, position, sentence, text, english[translation[ru_id]]))

	chosen: dict[str, dict] = {}
	for word in words:
		picks = sorted(candidates.get(word["key"], []), key=lambda c: c[:3])[:MAX_SENTENCES]
		for _rank, _len, _id, position, sentence, text, en in picks:
			item = chosen.setdefault(sentence["ref"], {**sentence, "en": squash(en), "ru": stress_text(squash(text), stressed_forms), "words": []})
			item["words"].append({"position": position, "word": word["key"]})
	log(f"  {len(chosen)} Tatoeba sentences for {sum(1 for w in words if candidates.get(w['key']))} words")
	return sorted(chosen.values(), key=lambda s: s["ref"])


# Which pymorphy3 POS a token may have to count as an occurrence of a word.
POS_GROUPS = {
	"adj": {"adj"},
	"adv": {"adv", "pred"},
	"conj": {"conj"},
	"intj": {"intj"},
	"noun": {"noun"},
	"num": {"num"},
	"part": {"part"},
	"phrase": set(),
	"pred": {"pred", "adv"},
	"prep": {"prep"},
	"pron": {"pron", "adj"},
	"verb": {"verb"},
}


def stress_text(text: str, stressed_forms: dict) -> str:
	"""Mark stress on each word whose stress Wiktionary gives unambiguously."""

	def mark(match: re.Match) -> str:
		token = match.group(0)
		options = stressed_forms.get(token.lower())
		# Monosyllables go unmarked, as in Wiktionary headwords.
		if sum(token.lower().count(v) for v in "аеёиоуыэюя") < 2:
			return token
		if options and len(options) == 1:
			return apply_stress(token, next(iter(options)))
		return token

	return CYRILLIC_WORD.sub(mark, text)


# ---------------------------------------------------------------------------


# Draft Explore sets: learner-friendly groupings of Wiktionary topical
# categories. An editor reorders, renames and approves them (M8).
COLLECTIONS = [
	("time", "Time", {"Time", "Times of day"}),
	("food-and-drink", "Food and drink", {"Food and drink", "Foods"}),
	("family", "Family", {"Male family members", "Female family members", "Marriage"}),
	("body", "The body", {"Anatomy"}),
	("clothing", "Clothing", {"Clothing"}),
	("home", "Home and buildings", {"Buildings", "Furniture"}),
	("jobs", "Jobs", {"Occupations"}),
	("nature", "Nature and weather", {"Landforms", "Bodies of water", "Water", "Weather"}),
	("feelings", "Feelings", {"Fear", "Love", "Anger"}),
	("getting-around", "Getting around", {"Rail transportation", "Roads"}),
	("colours", "Colours", {"Colors of the rainbow"}),
	("languages", "Languages", {"Languages"}),
	("music", "Music", {"Music"}),
]


def build_collections(words: list[dict]) -> tuple[list[dict], list[dict]]:
	"""Topic tags from Wiktionary's ru: categories, and draft Explore sets."""
	topics = sorted({topic for word in words for topic in word["topics"]})
	tags = [{"label": topic, "slug": slugify(topic)} for topic in topics]
	collections = []
	for slug, title, wanted in COLLECTIONS:
		members = [w for w in words if wanted & set(w["topics"]) and not w["heldReason"]]
		if len(members) < COLLECTION_MIN_WORDS:
			continue
		members = sorted(members, key=lambda w: (w["frequencyRank"], w["key"]))[:COLLECTION_MAX_WORDS]
		collections.append({"slug": slug, "title": title, "words": [w["key"] for w in members]})
	return tags, collections


def slugify(text: str) -> str:
	return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def main() -> None:
	parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
	parser.add_argument("--words", type=int, default=5000, help="how many top lemmas to import")
	args = parser.parse_args()

	lemmas = load_lemmas()
	words, stressed_forms = select_words(lemmas, args.words)
	resolve_relations(words)
	roots = read_roots(words)
	sentences = read_sentences(words, lemmas, stressed_forms)
	for word in words:
		word.setdefault("roots", [])
		for example in word["examples"]:
			example["ru"] = example["ru"] if STRESS in example["ru"] else stress_text(example["ru"], stressed_forms)
	tags, collections = build_collections(words)

	manifest = json.loads((SEED / "sources.json").read_text(encoding="utf-8"))
	snapshots = {s["id"]: s["sha256"] for s in manifest["sources"]}
	OUT.parent.mkdir(parents=True, exist_ok=True)
	doc = {
		"collections": collections,
		"roots": roots,
		"sentences": sentences,
		"snapshots": snapshots,
		"tags": tags,
		"words": sorted(words, key=lambda w: (w["frequencyRank"], w["key"])),
	}
	OUT.write_text(json.dumps(doc, ensure_ascii=False, sort_keys=True, indent=None, separators=(",", ":")) + "\n", encoding="utf-8")
	log(f"wrote {len(words)} words, {len(roots)} roots, {len(sentences)} sentences, {len(collections)} collections to {OUT}")


if __name__ == "__main__":
	main()
