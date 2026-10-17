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
import math
import re
import sys
import tarfile
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import pymorphy3

from build_lemma_frequency import load_form_tags, parse_weights, row_key

SEED = Path(__file__).resolve().parent.parent
CACHE = SEED / ".cache"
OUT = SEED / "build" / "content.json"
LEMMAS = SEED / "data" / "lemma-frequency.tsv"
CORRECTIONS = SEED / "data" / "corrections.tsv"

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
# Senses with these tags are dropped (docs/seed-sources.md §6).
DROP_SENSE_TAGS = {"archaic", "obsolete", "dated", "dialectal", "rare", "regional", "nonstandard", "misspelling"}
# Lemma keys common in film and TV dialogue (spoken Zipf at least
# CURRENT_ZIPF): a "dated" label on them is wrong for today's Russian
# (ина́че is labelled dated for an old stress).
CURRENT_ZIPF = 4.5
CURRENT: set[str] = set()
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
# wiktextract's own markers, not grammar.
NOISE_FORM_TAGS = {"error-unrecognized-form"}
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
# Capitalised words are imported only when they name a place: countries,
# cities, regions, rivers. People's names, brands and organisations are not.
PLACE_GLOSS = re.compile(
	r"\b(countr(y|ies)|city|capital|continent|supercontinent|region|river|sea|ocean|lake|islands?|peninsula|mountains?|republic|oblast|krai|province|state|territory|town|Europe|Asia|Africa|America)\b"
)
NOT_PLACE_GLOSS = re.compile(r"given name|surname|patronymic|company|brand|automobile|newspaper|club|band\b", re.I)
# Senses that only mark an abbreviation.
ABBREVIATION_TAGS = {"abbreviation", "initialism", "acronym"}
# A headword: Cyrillic words joined by hyphens, with stress marks.
HEADWORD = re.compile(r"[А-ЯЁа-яё́̀]+(?:-[А-ЯЁа-яё́̀]+)*")
# Pre-1918 letters, which some Wiktionary tables still list.
PRE_REFORM = re.compile(r"[ѣѢіІѳѲѵѴ]|ъ\b")
FOOTNOTE = re.compile(r"\s*[⁰¹²³⁴⁵⁶⁷⁸⁹]+")
# Rank given to a homograph OpenRussian doesn't list (о́писать beside
# описа́ть): it then gets well under 1% of the row.
UNRANKED = 300_000
# Endings OpenCorpora uses in old or mistaken lemma spellings, and the
# dictionary's.
ALT_ENDINGS = (("ие", "ье"), ("ый", "ой"))
# An aspect partner comes in with its verb only from this high in the list.
PARTNER_MAX_RANK = 8_000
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
			if float(row["zipf_spoken"]) >= CURRENT_ZIPF:
				CURRENT.add(key(row["lemma"]))
	return rows


# ---------------------------------------------------------------------------
# English Wiktionary


def canonical(entry: dict) -> tuple[str, set[str]]:
	"""The stressed headword and its head tags.

	wiktextract's canonical form sometimes carries more than the word: a
	romanisation ("к (k)"), punctuation ("ого́!") or the rest of the head line
	("води́тель m anim verbal noun of води́ть"). Keep the part that spells the
	page's word; fall back to the bare page title.
	"""
	for form in entry.get("forms", []):
		if "canonical" in form.get("tags", []):
			text = nfc(form["form"]).strip()
			for candidate in (text, *HEADWORD.findall(text)):
				if key(candidate) == key(entry["word"]) and HEADWORD.fullmatch(candidate):
					return unstress_monosyllables(candidate), set(form["tags"])
			break
	return nfc(entry["word"]), set()


def entry_pos(entry: dict) -> str:
	"""Our part of speech. Wiktionary files predicatives (можно, надо) as adjectives."""
	for template in entry.get("head_templates", []):
		if template.get("args", {}).get("2") == "predicative":
			return "pred"
	return POS[entry["pos"]][0]


def row_parts(entry: dict) -> set[str]:
	"""Frequency-list parts of speech (pymorphy3's) this entry may take frequency from."""
	if entry_pos(entry) == "pred":
		return {"pred", "adv"}
	return POS[entry["pos"]][1]


def exclusion(entry: dict, lemma: str) -> str | None:
	"""Why an entry is never imported, or None."""
	if " " in entry["word"]:
		return "multiword"
	if not HEADWORD.fullmatch(lemma):
		return "not-cyrillic"
	bare = strip_stress(lemma)
	if len(bare) >= 2 and (bare.isupper() or not re.search("[аеёиоуыэюя]", bare.lower())):
		return "abbreviation"
	senses = usable_senses(entry)
	if senses and all(ABBREVIATION_TAGS & set(s.get("tags", [])) for s in senses):
		return "abbreviation"
	if len(bare) == 1 and entry["pos"] in ("noun", "name"):
		return "letter"
	if bare[0].isupper() or entry["pos"] == "name":
		glosses = " ".join(s["glosses"][-1] for s in senses[:2])
		if not PLACE_GLOSS.search(glosses) or NOT_PLACE_GLOSS.search(glosses):
			return "proper-name"
	return None


def degree_headword(entry: dict, tags: set[str]) -> bool:
	"""лу́чший, a headword of its own whose senses say "superlative degree of хоро́ший"."""
	return bool(tags & {"comparative", "superlative"}) and any(t.get("name") == "ru-adj" for t in entry.get("head_templates", []))


def spilled_labels(senses: list[dict]) -> set[str]:
	"""Labels wiktextract put on every sense of an entry that no gloss shows.

	челове́к has "poetic" on all its senses and хвати́ть "colloquial" on all
	of them, "to suffice" included: a label from a note or a neighbouring
	line, not one Wiktionary gives the senses. A real label shows in the
	sense's raw gloss, "(vulgar) dick".
	"""
	if len(senses) < 2:
		return set()
	shared = set.intersection(*(set(s.get("tags", [])) & SENSE_LABELS for s in senses))
	shown = " ".join(g for s in senses for g in s.get("raw_glosses", [])).lower()
	return {label for label in shared if label.split("-")[-1][:5] not in shown}


def usable_senses(entry: dict) -> list[dict]:
	senses = []
	for sense in entry.get("senses", []):
		tags = set(sense.get("tags", []))
		# "archaic, standard" marks an old stress that is still standard (судья́).
		dropped = tags & DROP_SENSE_TAGS
		if dropped == {"dated"} and key(entry["word"]) in CURRENT:
			dropped = set()
		if not sense.get("glosses") or (dropped and "standard" not in tags):
			continue
		# Only a real form_of/alt_of link makes a sense an inflection or a
		# spelling variant; wiktextract also tags deverbal nouns (родитель,
		# стоимость) "form-of". Pronoun case forms stay: её and их are words
		# learners look up, and "accusative of она́: her" is their meaning.
		if sense.get("alt_of") or (sense.get("form_of") and entry.get("pos") != "pron" and not degree_headword(entry, tags)):
			continue
		if not clean_gloss(sense["glosses"][-1]):
			continue
		senses.append(sense)
	return senses


# "(v tečenije)" after a Cyrillic word: a romanisation, noise for learners.
# One level of nesting too: "так (же) (tak (že))".
ROMANISED = re.compile(r"(?:(?<=[А-ЯЁа-яё́])|(?<=[А-ЯЁа-яё́]\)))\s+\((?![^)]*[А-ЯЁа-яё])(?:[^()]|\([^()А-ЯЁа-яё]*\))*[a-zʹʺ](?:[^()]|\([^()А-ЯЁа-яё]*\))*\)")


DEGREE_GLOSS = re.compile(r"^(comparative|superlative) degree of (\S+): (.+)$")


def clean_gloss(gloss: str) -> str:
	"""A gloss without romanisations; empty when it's only a grammar heading."""
	gloss = squash(ROMANISED.sub("", nfc(gloss)))
	# "superlative degree of хоро́ший: best" puts the meaning last.
	gloss = DEGREE_GLOSS.sub(r"\3 (\1 of \2)", gloss)
	# "[with accusative]" or "(expressing something to talk about)" alone
	# heads a group of senses rather than giving a meaning.
	if re.fullmatch(r"\[[^\]]*\]|\([^)]*\)", gloss):
		return ""
	return gloss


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
			# "(по)но́вее" lists two comparatives; keep the plain one. Skip
			# head-line notes such as "of ма́лый".
			plain = re.sub(r"\([^)]*\)", "", text).strip()
			if HEADWORD.fullmatch(plain):
				head.append((plain, tags))
	# Some adjectives give the comparative only in the head template's
	# arguments (ма́ленький: "ме́ньше<q:comparative of ма́лый>").
	if entry["pos"] == "adj" and not any("comparative" in tags for _, tags in head):
		for template in entry.get("head_templates", []):
			if template.get("name") == "ru-adj":
				arg = template.get("args", {}).get("2", "")
				# The modifiers nest (<q:comparative of <i>ма́лый</i>>): strip
				# from the inside out.
				while re.search(r"<[^<>]*>", arg):
					arg = re.sub(r"<[^<>]*>", "", arg)
				first = arg.split(",")[0].strip()
				if HEADWORD.fullmatch(first) and syllables(first) > 0:
					head.append((first, ["comparative"]))
	forms, seen = [], {}
	for text, tags in table + head:
		tags = [t for t in tags if t not in NOISE_FORM_TAGS]
		# Tables repeat the past plural under each gender (зна́ли); it has none.
		if "past" in tags and "plural" in tags:
			tags = [t for t in tags if t not in {"masculine", "feminine", "neuter"}]
		text = unstress_monosyllables(FOOTNOTE.sub("", text))
		# * and ⟐ mark hypothetical forms (plurals of воздух, мясо).
		if "*" in text or "⟐" in text or PRE_REFORM.search(text) or "vocative" in tags:
			continue
		# Where a table gives two forms for one slot (второ́й, второ́ю), the
		# first is the standard one.
		# Pronouns' н- forms after prepositions (него́, неё) share a slot with
		# его́, её and are kept too.
		slot = tuple(sorted(tags))
		if slot in seen and not (forms and fold(text) == "н" + fold(seen[slot])):
			continue
		seen.setdefault(slot, text)
		forms.append({"form": text, "tags": sorted(tags)})
	return forms[:MAX_FORMS], partners


def syllables(token: str) -> int:
	return sum(strip_stress(token).lower().count(v) for v in "аеёиоуыэюя")


def unstress_monosyllables(text: str) -> str:
	"""Drop stress marks from one-syllable words (зна́ть → знать), as headwords do."""
	return " ".join(strip_stress(t) if syllables(t) == 1 else t for t in text.split(" "))


_morph = None


def morph() -> pymorphy3.MorphAnalyzer:
	global _morph
	if _morph is None:
		_morph = pymorphy3.MorphAnalyzer()
	return _morph


def fold(text: str) -> str:
	return strip_stress(text).lower().replace("ё", "е")


def lemma_forms(lemma: str, forms: list[dict]) -> list[dict]:
	"""Drop table forms that belong to another word.

	wiktextract copies whole shared tables: every personal pronoun gets all of
	я, ты, он…, and some verbs pick up suppletive or archaic forms (жела́я for
	хоте́ть, поше́дши). When OpenCorpora knows the lemma, a one-word form must
	be one of its forms there too.
	"""
	base = fold(lemma)
	if base not in {fold(p.normal_form) for p in morph().parse(base)}:
		return forms
	kept = []
	for form in forms:
		text = form["form"]
		# Imperatives and comparatives stay: OpenCorpora files поезжа́й under
		# поезжа́ть and ме́ньше under ма́лый.
		if " " in text or {"imperative", "comparative", "superlative"} & set(form["tags"]) or base in {fold(p.normal_form) for p in morph().parse(fold(text))}:
			kept.append(form)
	return third_person_forms(base, kept)


# The он/она/оно/они table is one shared table, and им, ним pass the
# OpenCorpora check for both он and они.
THIRD_PERSON_GENDER = {"он": "masculine", "она": "feminine", "оно": "neuter"}
GENDERS = {"masculine", "feminine", "neuter"}


def third_person_forms(base: str, forms: list[dict]) -> list[dict]:
	"""Keep a third-person pronoun's own column: он never gets the plural им."""
	if base not in THIRD_PERSON_GENDER and base != "они":
		return forms
	kept, seen = [], set()
	for form in forms:
		tags = form["tags"]
		if base == "они":
			if "singular" in tags:
				continue
			# Its rows come with and without "plural"; one of each slot is enough.
			tags = [t for t in tags if t not in GENDERS | {"plural"}]
		elif THIRD_PERSON_GENDER[base] not in tags and "nominative" not in tags:
			continue
		slot = (form["form"], tuple(tags))
		if slot not in seen:
			seen.add(slot)
			kept.append({**form, "tags": tags})
	return kept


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


# Every spelling Wiktionary gives as a form (ё kept), for restoring ё.
KNOWN_FORMS: set[str] = set()
# Stressed locative forms (в лесу́, на цепи́), which take over after в or на,
# with the headword they are a form of.
LOCATIVE_FORMS: dict[str, tuple[str, str]] = {}
# Set phrases whose stress the locative rule would get wrong.
PHRASE_STRESS = {"на связи": "свя́зи"}
# Each spelling's stresses by headword: лесу is ле́су and лесу́ of лес, while
# полку is по́лку of полка and полку́ of полк.
LEMMA_STRESSES: dict[str, dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))


def read_wiktionary(wanted_keys: set[str]) -> tuple[dict, dict]:
	"""Entries for the wanted lemma keys, and a form → stressed spellings map."""
	entries = defaultdict(list)
	stressed_forms: dict[str, Counter] = defaultdict(Counter)
	with gzip.open(CACHE / "enwiktionary-ru.jsonl.gz", "rt", encoding="utf-8") as lines:
		for line in lines:
			entry = json.loads(line)
			for form in entry.get("forms", []):
				text = nfc(form.get("form", ""))
				tags = set(form.get("tags", []))
				if " " in text or tags & {"romanization", "dated", "archaic", "alternative", "obsolete"}:
					continue
				KNOWN_FORMS.add(strip_stress(text).lower())
				if STRESS in text:
					stressed_forms[strip_stress(text).lower()][text.lower()] += 1
					LEMMA_STRESSES[strip_stress(text).lower()][entry.get("word", "")].add(text.lower())
					if "locative" in tags:
						LOCATIVE_FORMS[strip_stress(text).lower()] = (text.lower(), entry.get("word", ""))
			if entry.get("pos") in POS and key(entry["word"]) in wanted_keys:
				entries[key(entry["word"])].append(entry)
	return entries, stressed_forms


def build_word(entries: list[dict]) -> dict | None:
	"""Merge the Wiktionary entries that share one stressed lemma into a word.

	Rank and frequency are set later, from every frequency row the word
	takes a share of.
	"""
	first = entries[0]
	lemma, head_tags = canonical(first)
	pos = entry_pos(first)
	senses, examples, forms, partners, related, topics = [], [], [], defaultdict(list), defaultdict(list), set()
	ipa = None
	for entry in entries:
		entry_senses = usable_senses(entry)
		spilled = spilled_labels(entry_senses)
		for sense in entry_senses:
			if len(senses) >= MAX_SENSES:
				break
			labels = sorted((set(sense.get("tags", [])) & SENSE_LABELS) - spilled)
			position = len(senses)
			senses.append({"gloss": clean_gloss(sense["glosses"][-1]), "labels": labels})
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
			forms = lemma_forms(lemma, forms)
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
	# A pronoun page that only gives case forms (том, нём, всего) isn't a
	# word of its own; её and его́ are, through their possessive meaning.
	if not senses or all(s.get("form_of") and not degree_headword(e, set(s.get("tags", []))) for e in entries for s in usable_senses(e)):
		return None
	# Only the entry's own head line counts: categories are per page, so вода́
	# would pick up "animate, masculine" from во́да on the same page. Where the
	# head line gives two values (ко́фе: masculine, neuter; лицо́: animate and
	# inanimate) fill_facts decides from OpenRussian and OpenCorpora.
	genders = head_tags & GENDERS
	# Plural-only nouns (де́ньги, су́тки) have no gender, whatever the head
	# line inherits from the old singular.
	plural_only = "plural" in head_tags and "singular" not in head_tags
	if plural_only:
		genders = set()
	gender = next(iter(genders)) if len(genders) == 1 else None
	aspect = None
	if pos == "verb":
		has = head_tags & {"imperfective", "perfective"}
		aspect = "biaspectual" if len(has) == 2 else next(iter(has), None)
	animacy = head_tags & {"animate", "inanimate"}
	animate = animacy == {"animate"} if len(animacy) == 1 and pos == "noun" else None
	return {
		"animate": animate,
		"aspect": aspect,
		"bare": strip_stress(lemma),
		"examples": examples[:MAX_WIKI_EXAMPLES],
		"forms": forms,
		"frequencyRank": None,
		"gender": gender if pos == "noun" else None,
		"heldReason": None,
		"headGenders": sorted(genders),
		"headPlural": plural_only,
		"ipa": ipa,
		"key": f"{key(lemma)}|{pos}|{lemma}",
		"lemma": lemma,
		"pos": pos,
		"relations": {k: sorted(set(v)) for k, v in {**related, **partners}.items()},
		"senses": senses,
		"sourceRef": f"{first['word']}#{first['pos']}" + (f"-{first['etymology_number']}" if first.get("etymology_number") else ""),
		"topics": sorted(topics),
		"zipf": None,
	}


def select_words(lemmas: list[dict], top: int, openrussian: dict) -> tuple[list[dict], dict]:
	"""The top words by frequency, and Wiktionary's form → stressed spellings map.

	The frequency list counts (unstressed lemma, part of speech) rows; a word
	is a stressed Wiktionary headword. Each row's frequency is shared among the
	words it can belong to: by part of speech, by capitalisation (Россия
	against россия, from the row's proper_share) and, between homographs
	(пора́ and по́ра), by OpenRussian's frequency order. A word's frequency is
	the sum of its shares, so спасибо (counted as noun, interjection and
	particle) gets all three, and a rare homograph no longer rides on a common
	one's rank.
	"""
	by_key = defaultdict(list)
	for row in lemmas:
		by_key[row["key"]].append(row)
	log("reading English Wiktionary")
	wanted = set(by_key) | {k[: -len(old)] + new for k in by_key for old, new in ALT_ENDINGS if k.endswith(old)}
	entries, stressed_forms = read_wiktionary(wanted)

	built: dict[tuple, dict | None] = {}
	excluded: dict[str, str] = {}
	score: dict[str, float] = defaultdict(float)
	words: dict[str, dict] = {}

	def candidates(row: dict, usable: list[dict]) -> list[list[dict]]:
		matching = [e for e in usable if row["pos"] in row_parts(e)]
		if not matching and row["pos"] not in {"noun", "verb"}:
			# pymorphy3 and Wiktionary often disagree on function words
			# (который: adj or pron; также: particle or adverb). The frequency is
			# right either way, so take them.
			matching = [e for e in usable if e["pos"] not in {"noun", "verb", "name"}]
		if not matching and row["pos"] == "noun":
			# спасибо (intj), миллион (num) count as nouns for pymorphy3.
			matching = [e for e in usable if e["pos"] in {"intj", "num"}]
		# Same stress merges (лук: onion, bow); different stress stays apart
		# (за́мок, замо́к).
		groups: dict[tuple[str, str], list[dict]] = defaultdict(list)
		for entry in matching:
			groups[(canonical(entry)[0], entry_pos(entry))].append(entry)
		# An interjection and a noun spelled alike are one card: приве́т (a
		# greeting; hello!), блин (a pancake; damn!), чай (tea; methinks).
		# Taggers count both as the noun; the AI ranks which sense is core.
		# An adverb and a predicative spelled and stressed alike are one card
		# too: гро́мко (loudly; it's loud), хо́лодно.
		for (lemma, pos), entries in list(groups.items()):
			if pos == "pred" and (lemma, "adv") in groups:
				groups[(lemma, "adv")].extend(groups.pop((lemma, pos)))
		if row["pos"] == "noun":
			for entry in usable:
				if entry["pos"] == "intj":
					lemma = canonical(entry)[0]
					if (lemma, "noun") in groups:
						groups[(lemma, "noun")].append(entry)
		return list(groups.values())

	def word_for(group: list[dict]) -> dict | None:
		ids = tuple(id(e) for e in group)
		if ids not in built:
			word = build_word(group)
			if word:
				reason = exclusion(group[0], word["lemma"])
				if reason:
					excluded[word["key"]] = reason
				else:
					word = words.setdefault(word["key"], word)
			built[ids] = word
		return built[ids]

	for row_key, rows in by_key.items():
		usable = [e for e in entries.get(row_key, []) if usable_senses(e)]
		if not usable:
			# OpenCorpora files some lemmas under an old spelling: счастие for
			# сча́стье, основный for основно́й.
			for old, new in ALT_ENDINGS:
				if row_key.endswith(old):
					usable = [e for e in entries.get(row_key[: -len(old)] + new, []) if usable_senses(e)]
					if usable:
						break
		for row in rows:
			cands = [w for w in (word_for(g) for g in candidates(row, usable)) if w]
			for word, share in zip(cands, homograph_shares(row, cands, openrussian)):
				score[word["key"]] += 10 ** row["zipf"] * share

	# A score of 0 is a common noun whose row is all name uses (ча́рли).
	ranked = sorted((k for k in score if k not in excluded and k in words and score[k] > 0), key=lambda k: (-score[k], k))
	for rank, word_key in enumerate(ranked, start=1):
		words[word_key]["frequencyRank"] = rank
		words[word_key]["zipf"] = round(math.log10(score[word_key]), 2)
	# Aspect partners come in with their verb (сказа́ть brings говори́ть
	# forward), inside the same budget.
	by_lemma = defaultdict(list)
	for word in words.values():
		if word["frequencyRank"] and word["pos"] == "verb":
			by_lemma[key(word["lemma"])].append(word)
	chosen, have, partners = [], set(), 0
	for word_key in ranked:
		if len(chosen) >= top:
			break
		if word_key in have:
			continue
		word = words[word_key]
		chosen.append(word)
		have.add(word_key)
		for partner in word["relations"].get("aspect_partner", []):
			# спланировать's partner is плани́ровать (plan), not планирова́ть
			# (glide): match the stress when the partner has it.
			same = by_lemma.get(key(partner), [])
			stressed = [w for w in same if nfc(w["lemma"]).lower() == nfc(partner).lower()]
			for other in stressed or same:
				# A partner far down the list (a rare prefixed perfective) stays out.
				if other["key"] not in have and len(chosen) < top and other["frequencyRank"] <= PARTNER_MAX_RANK:
					chosen.append(other)
					have.add(other["key"])
					partners += other["frequencyRank"] > word["frequencyRank"]
	reasons = Counter(excluded.values())
	log(f"  {len(chosen)} words, {partners} of them aspect partners brought forward; never imported: " + ", ".join(f"{n} {r}" for r, n in reasons.most_common()))
	return chosen, stressed_forms


def load_openrussian() -> dict[str, list[dict]]:
	"""OpenRussian rows by lowercased stressed lemma (U+0301 for its apostrophe)."""
	rows = defaultdict(list)
	with gzip.open(CACHE / "openrussian.jsonl.gz", "rt", encoding="utf-8") as lines:
		for line in lines:
			row = json.loads(line)
			stressed = nfc(row["accented"].replace("'", STRESS)).lower()
			rows[stressed].append(row)
	return rows


OPENRUSSIAN_GENDER = {"m": "masculine", "f": "feminine", "n": "neuter"}
OPENRUSSIAN_ASPECT = {"imperfective": "imperfective", "perfective": "perfective", "both": "biaspectual"}
MORPH_GENDER = {"masc": "masculine", "femn": "feminine", "neut": "neuter", "ms-f": "common"}


def fill_facts(words: list[dict], openrussian: dict) -> Counter:
	"""Gender, animacy and aspect where Wiktionary's entry doesn't give them.

	OpenRussian first (same stressed lemma and part of speech), then
	OpenCorpora through pymorphy3. Returns how many facts came from each.
	"""
	filled: Counter = Counter()
	for word in words:
		kind = {"noun": "nouns", "verb": "verbs"}.get(word["pos"])
		if not kind:
			continue
		rows = [r for r in openrussian.get(word["lemma"].lower(), []) if r["kind"] == kind]
		row = rows[0] if rows else {}
		parses = [p for p in morph().parse(fold(word["lemma"])) if fold(p.normal_form) == fold(word["lemma"])]
		tag = next((p.tag for p in parses if p.tag.POS == ("NOUN" if kind == "nouns" else "INFN")), None)
		if word["pos"] == "noun":
			# Plural-only nouns (де́ньги, су́тки) have no gender.
			if word["gender"] is None and not word["headPlural"]:
				gender = OPENRUSSIAN_GENDER.get(row.get("gender", ""))
				source = "openrussian"
				if not gender and {"masculine", "feminine"} <= set(word["headGenders"]):
					# сирота́, колле́га: either gender, by who is meant.
					gender, source = "common", "wiktionary"
				if not gender and tag:
					gender, source = MORPH_GENDER.get(tag.gender or ""), "opencorpora"
				if gender:
					word["gender"] = gender
					filled[f"gender from {source}"] += 1
			if word["animate"] is None:
				animate = {"1": True, "0": False}.get(row.get("animate", ""))
				source = "openrussian"
				if animate is None and tag and tag.animacy:
					animate, source = tag.animacy == "anim", "opencorpora"
				if animate is not None:
					word["animate"] = animate
					filled[f"animacy from {source}"] += 1
		elif word["aspect"] == "biaspectual" and row.get("aspect") in ("imperfective", "perfective"):
			# Wiktionary marks verbs biaspectual for a rare or dated use (бежа́ть
			# as "escape"); OpenRussian gives the aspect learners use.
			word["aspect"] = row["aspect"]
			filled["aspect from openrussian (was biaspectual)"] += 1
		elif word["aspect"] is None:
			aspect = OPENRUSSIAN_ASPECT.get(row.get("aspect", ""))
			source = "openrussian"
			if not aspect and tag and tag.aspect:
				aspect, source = {"perf": "perfective", "impf": "imperfective"}[tag.aspect], "opencorpora"
			if aspect:
				word["aspect"] = aspect
				filled[f"aspect from {source}"] += 1
	return filled


def homograph_shares(row: dict, words: list[dict], openrussian: dict) -> list[float]:
	"""How one frequency row splits among the words it can belong to."""
	if not words:
		return []
	# Name uses of a form never count for a common noun, whether or not the
	# name is imported: Наде́жда doesn't make наде́жда more frequent, and
	# "ча́рли" (Charlie) gets nothing.
	capital = [w["lemma"][0].isupper() for w in words]
	proper = row["proper_share"]
	# A row with only capitalised candidates (москва) is the name's own.
	case_share = {True: 1.0 if all(capital) else max(proper, 0.02), False: 1 - proper}
	prior = []
	for word in words:
		ranks = [r["rank"] for r in openrussian.get(word["lemma"].lower(), [])]
		prior.append(1 / (min(ranks, default=UNRANKED) + 100))
	# OpenRussian ranks one homograph of a spelling and leaves the rest near
	# the bottom, sometimes the wrong one (спе́шить 'to dismount' over спеши́ть
	# 'to hurry'). A checked "prefer" correction swaps in the best rank.
	preferred = [w["lemma"] in PREFERRED for w in words]
	if any(preferred) and not all(preferred):
		best = max(prior)
		prior = [best if p else 1 / (UNRANKED + 100) for p in preferred]
	shares = []
	for word, is_capital, p in zip(words, capital, prior):
		same_case = sum(q for c, q in zip(capital, prior) if c == is_capital)
		shares.append(case_share[is_capital] * p / same_case)
	return shares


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


def read_preferred() -> set[str]:
	"""Homographs a "prefer" correction gives their spelling's frequency to."""
	preferred = set()
	for line in CORRECTIONS.read_text(encoding="utf-8").splitlines():
		if line.strip() and not line.startswith("#"):
			lemma, _pos, fix, _value, _why = line.split("\t")
			if fix == "prefer":
				preferred.add(nfc(lemma.replace("'", STRESS)))
	return preferred


PREFERRED = read_preferred()


def apply_corrections(words: list[dict]) -> Counter:
	"""Hand-checked fixes from data/corrections.tsv, applied last so they win."""
	by_lemma = {(w["lemma"], w["pos"]): w for w in words}
	by_spelling = defaultdict(list)
	for word in words:
		if word["pos"] == "verb":
			by_spelling[word["lemma"]].append(word)
	applied: Counter = Counter()

	def link(word: dict, other: dict, on: bool) -> None:
		for a, b in ((word, other), (other, word)):
			edge = {"kind": "aspect_partner", "word": b["key"]}
			if on and edge not in a["relations"]:
				a["relations"].append(edge)
				a["relations"].sort(key=lambda l: (l["kind"], l["word"]))
			elif not on and edge in a["relations"]:
				a["relations"].remove(edge)

	for line in CORRECTIONS.read_text(encoding="utf-8").splitlines():
		if not line.strip() or line.startswith("#"):
			continue
		lemma, pos, fix, value, _why = line.split("\t")
		word = by_lemma.get((nfc(lemma.replace("'", STRESS)), pos))
		if word is None:
			applied["not imported"] += 1
			continue
		if fix == "prefer":
			pass
		elif fix in ("gender", "aspect"):
			word[fix] = value
		else:
			others = by_spelling.get(nfc(value.replace("'", STRESS)), [])
			if not others:
				applied["partner not imported"] += 1
				continue
			for other in others:
				link(word, other, on=fix == "pair")
		applied[fix] += 1
	return applied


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


# An abbreviation inside a sentence: "т. д.", "г.", "ул." followed by more text.
ABBREVIATED = re.compile(r"(?<![А-ЯЁа-яё])[а-яё]{1,3}\.(?=\s*[а-яё,])")
# What may come right before a sentence-initial word: nothing, an end mark, a
# quote or a dash, then spaces.
SENTENCE_BREAK = re.compile(r"(?:^|[.!?…«„\"“—–-])[\s«„\"“]*$")


def native_speakers() -> set[str]:
	"""Tatoeba users who give Russian as their native language (level 5)."""
	names = set()
	with tarfile.open(CACHE / "tatoeba-user-languages.tar.bz2", "r:bz2") as tar:
		member = next(m for m in tar.getmembers() if m.name.endswith(".csv"))
		with tar.extractfile(member) as f:
			for raw in f:
				cols = raw.decode("utf-8").rstrip("\n").split("\t")
				if len(cols) > 2 and cols[0] == "rus" and cols[1] == "5":
					names.add(cols[2])
	return names


GLOSS_WORD = re.compile(r"[a-z]{4,}")
GLOSS_STOPWORDS = {"used", "with", "that", "this", "from", "into", "something", "someone", "somebody", "thing", "being", "also", "which", "what", "have", "make", "very", "more", "most", "other", "such", "some", "only", "about", "their", "there", "when", "where", "form", "sense", "usually", "especially", "colloquial", "informal", "figuratively"}


def gloss_words(word: dict) -> set[str]:
	return {w for s in word["senses"] for w in GLOSS_WORD.findall(s["gloss"].lower())} - GLOSS_STOPWORDS


def by_translation(words: list[dict], english: str) -> list[dict]:
	"""The homographs whose own gloss words (not shared with the others) the translation uses."""
	found = GLOSS_WORD.findall(english.lower())
	# Plurals count too: "castles" for "castle".
	text = set(found) | {w[:-1] for w in found if w.endswith("s")}
	own = []
	for word in words:
		others = set().union(*(gloss_words(w) for w in words if w is not word))
		if (gloss_words(word) - others) & text:
			own.append(word)
	return own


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

	native = native_speakers()
	form_tags = load_form_tags()
	parse_cache: dict[str, tuple[str, str, int] | None] = {}

	def analyse(token: str):
		"""The token's likeliest (lemma key, part of speech, frequency rank), using how the form is used in context."""
		lower = token.lower()
		if lower not in parse_cache:
			weighted = parse_weights(morph, lower, form_tags)
			best = max(weighted, key=lambda pw: pw[1], default=None)
			if best:
				lemma, pos = row_key(best[0], lower)
				lemma_key = row_lemma = key(lemma)
				# The same old spellings as select_words: счастие is сча́стье.
				for old, new in ALT_ENDINGS:
					if lemma_key not in word_index and lemma_key.endswith(old):
						lemma_key = lemma_key[: -len(old)] + new
				parse_cache[lower] = (lemma_key, pos, rank_of.get((row_lemma, pos), 99_999))
			else:
				parse_cache[lower] = None
		return parse_cache[lower]

	candidates = defaultdict(list)
	for ru_id in sorted(translation):
		text, author = russian[ru_id]
		# Native speakers' sentences only; no Latin, digits or abbreviations (т. д.).
		if author not in native or len(text) > 90 or re.search(r"[A-Za-z0-9]", text) or ABBREVIATED.search(text):
			continue
		matches = list(CYRILLIC_WORD.finditer(text))
		tokens = [m.group(0) for m in matches]
		if not SENTENCE_TOKENS[0] <= len(tokens) <= SENTENCE_TOKENS[1]:
			continue
		ranks, hits = [], []
		for position, (match, token) in enumerate(zip(matches, tokens)):
			# A capital inside a sentence is a name: "Том" is not тот.
			mid_capital = token[0].isupper() and position > 0 and not SENTENCE_BREAK.search(text[: match.start()])
			parsed = analyse(token)
			if not parsed:
				ranks.append(99_999)
				continue
			lemma_key, pos, rank = parsed
			ranks.append(rank)
			same_lemma = [w for w in word_index.get(lemma_key, []) if not mid_capital or w["lemma"][0].isupper()]
			matching = [w for w in same_lemma if pos in POS_GROUPS[w["pos"]]]
			# The same fallbacks as select_words: pymorphy3 and Wiktionary
			# file function words differently (конечно: conjunction or adverb).
			if not matching and pos not in {"noun", "verb"}:
				matching = [w for w in same_lemma if w["pos"] not in {"noun", "verb"}]
			if not matching and pos == "noun":
				matching = [w for w in same_lemma if w["pos"] in {"intj", "num"}]
			# за́мок and замо́к can't be told apart in unstressed text; the
			# English translation can ("castle" or "lock").
			if len(matching) > 1:
				matching = by_translation(matching, english[translation[ru_id]])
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


# One-syllable words that can take the stress of the word after them
# (за́ городом, на́ пол, не́ был). Their mark is kept only then.
PROCLITICS = {"без", "в", "во", "до", "за", "из", "к", "ко", "на", "над", "не", "о", "об", "от", "по", "под", "при", "про", "с", "со", "у", "через"}


def restore_yo(token: str, stressed_forms: dict) -> str:
	"""еще → ещё when only the ё spelling is a known form."""
	lower = token.lower()
	if "е" not in lower or "ё" in lower or lower in KNOWN_FORMS or lower in stressed_forms:
		return token
	options = [i for i, ch in enumerate(lower) if ch == "е" and lower[:i] + "ё" + lower[i + 1 :] in KNOWN_FORMS]
	if len(options) != 1:
		return token
	i = options[0]
	return token[:i] + ("Ё" if token[i].isupper() else "ё") + token[i + 1 :]


# A word with any stress marks it already has (Wiktionary's examples are
# marked; Tatoeba's aren't).
MARKED_WORD = re.compile(r"[а-яёА-ЯЁ][а-яёА-ЯЁ\u0301\u0300]*(?:-[а-яёА-ЯЁ][а-яёА-ЯЁ\u0301\u0300]*)*")


# A spelling given this many times more often than any other stress of the
# same form wins: она́ (every pronoun table) over о́на (dated оный).
DOMINANT = 5


def dominant_stress(options: Counter | None) -> str | None:
	"""The stress of a form, when Wiktionary gives one, or one far more often."""
	if not options:
		return None
	ranked = options.most_common(2)
	if len(ranked) == 1 or ranked[0][1] >= DOMINANT * ranked[1][1]:
		return ranked[0][0]
	return None


def stress_text(text: str, stressed_forms: dict) -> str:
	"""Mark stress on each word whose stress Wiktionary gives unambiguously.

	Also restores ё where only the ё spelling is a word, and removes stress
	marks from one-syllable words (ве́сь), except a preposition or не that
	takes the stress of an unmarked word after it (за́ городом).
	"""
	tokens = list(MARKED_WORD.finditer(text))
	out, last = [], 0
	for i, match in enumerate(tokens):
		token = match.group(0)
		out.append(text[last : match.start()])
		last = match.end()
		if STRESS in token or GRAVE in token:
			if syllables(token) == 1:
				following = tokens[i + 1].group(0) if i + 1 < len(tokens) else ""
				shifted = strip_stress(token).lower() in PROCLITICS and following and STRESS not in following
				token = token if shifted else strip_stress(token)
			out.append(token)
			continue
		token = restore_yo(token, stressed_forms)
		lower = token.lower()
		before = tokens[i - 1].group(0).lower() if i > 0 else ""
		options = stressed_forms.get(lower)
		if f"{before} {lower}" in PHRASE_STRESS:
			stressed = PHRASE_STRESS[f"{before} {lower}"]
		elif before in {"в", "во", "на"} and options and len(options) > 1:
			# в лесу́, на цепи́: the locative, when its own word gives every
			# stress of the spelling, so the choice is that word's case.
			locative, lemma = LOCATIVE_FORMS.get(lower, ("", ""))
			own = LEMMA_STRESSES[lower].get(lemma, set())
			stressed = locative if locative and own == set(options) else None
		else:
			stressed = dominant_stress(options)
		# Monosyllables go unmarked, as in Wiktionary headwords.
		if syllables(token) >= 2 and stressed:
			token = apply_stress(token, stressed)
		out.append(token)
	out.append(text[last:])
	return "".join(out)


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
		members = [w for w in words if wanted & set(w["topics"])]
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
	openrussian = load_openrussian()
	words, stressed_forms = select_words(lemmas, args.words, openrussian)
	filled = fill_facts(words, openrussian)
	for word in words:
		del word["headGenders"], word["headPlural"]
	log("  " + ", ".join(f"{n} {what}" for what, n in sorted(filled.items())))
	resolve_relations(words)
	corrected = apply_corrections(words)
	log("  corrections: " + ", ".join(f"{n} {what}" for what, n in sorted(corrected.items())))
	roots = read_roots(words)
	sentences = read_sentences(words, lemmas, stressed_forms)
	for word in words:
		word.setdefault("roots", [])
		for example in word["examples"]:
			example["ru"] = stress_text(example["ru"], stressed_forms)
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
