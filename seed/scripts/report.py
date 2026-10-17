"""Quality report for seed/build/content.json: seed/build/report.md.

Run after build_content.py. Four parts:

1. Gold set: data/gold.tsv, about 200 hand-checked words (stress, part of
   speech, gender, animacy, aspect, key forms, first meaning), words that
   must not be imported, and homograph orderings. Scored on every build.
2. Defects: counts and examples of each known class of bad data.
3. Agreement with OpenRussian and OpenCorpora on stress, gender, animacy
   and aspect, with the disagreements listed for review.
4. Coverage against a reference frequency list, when RNC_FREQ points at a
   local copy of the Russian National Corpus frequency dictionary
   (freqrnc2011.csv). That list is not openly licensed: it's read only
   here, to check, and never copied into the seed.

Usage:
    uv run --with-requirements seed/requirements.txt seed/scripts/report.py [--strict]

--strict exits non-zero when the gold score drops below GOLD_MIN.
"""

import argparse
import csv
import gzip
import json
import os
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import pymorphy3

SEED = Path(__file__).resolve().parent.parent
CONTENT = SEED / "build" / "content.json"
GOLD = SEED / "data" / "gold.tsv"
OUT = SEED / "build" / "report.md"
STRESS = "́"
VOWELS = "аеёиоуыэюя"
GOLD_MIN = 0.95
# One-syllable words that take the stress of the word after them (бок о́ бок),
# as in build_content.py.
PROCLITICS = {"без", "в", "во", "до", "за", "из", "к", "ко", "на", "над", "не", "о", "об", "от", "по", "под", "при", "про", "с", "со", "у", "через"}
EXAMPLES = 15

FORM_SLOTS = {
	"gen.sg": {"genitive", "singular"},
	"nom.pl": {"nominative", "plural"},
	"gen.pl": {"genitive", "plural"},
	"dat.pl": {"dative", "plural"},
	"ins.sg": {"instrumental", "singular"},
	"prep.sg": {"prepositional", "singular"},
	"acc.sg": {"accusative", "singular"},
	"1sg": {"first-person", "singular"},
	"2sg": {"second-person", "singular"},
	"3pl": {"third-person", "plural"},
	"past.m": {"past", "masculine", "singular"},
	"past.f": {"past", "feminine", "singular"},
	"imp.sg": {"imperative", "singular"},
	"short.m": {"short-form", "masculine"},
	"short.f": {"short-form", "feminine"},
	"comp": {"comparative"},
}
GENDERS = {"m": "masculine", "f": "feminine", "n": "neuter", "c": "common", "-": None}
ASPECTS = {"impf": "imperfective", "pf": "perfective", "both": "biaspectual"}


def stressed(text: str) -> str:
	"""кни'га → кни́га."""
	return text.replace("'", STRESS)


def bare(text: str) -> str:
	return text.replace(STRESS, "").replace("̀", "")


def fold(text: str) -> str:
	return bare(text).lower().replace("ё", "е")


def syllables(text: str) -> int:
	return sum(bare(text).lower().count(v) for v in VOWELS)


def has_form(word: dict, slot: str, expected: str) -> bool:
	want = FORM_SLOTS[slot]
	for form in word["forms"]:
		tags = set(form["tags"])
		if want <= tags and " " not in form["form"] and form["form"] == expected:
			return True
	return False


def score_gold(words: list[dict], lines: list[str]) -> tuple[list[str], int, int]:
	by_lemma = defaultdict(list)
	for w in words:
		by_lemma[(w["lemma"], w["pos"])].append(w)
	rank = {(w["lemma"], w["pos"]): w["frequencyRank"] for w in words}
	failures, checks, passed = [], 0, 0

	def check(ok: bool, what: str) -> None:
		nonlocal checks, passed
		checks += 1
		passed += ok
		if not ok:
			failures.append(what)

	rows = csv.DictReader((line for line in lines if not line.startswith("#")), delimiter="\t")
	for row in rows:
		lemma, pos = stressed(row["lemma"]), row["pos"]
		if row["kind"] == "absent":
			check((lemma, pos) not in by_lemma, f"{lemma} [{pos}] should not be imported")
			continue
		if row["kind"] == "before":
			other = stressed(row["facts"])
			mine, theirs = rank.get((lemma, pos)), rank.get((other, pos))
			check(mine is not None and (theirs is None or mine < theirs), f"{lemma} (#{mine}) should rank above {other} (#{theirs})")
			continue
		# "num|noun": Wiktionary may file the word under either.
		found = next((by_lemma[(lemma, p)] for p in pos.split("|") if (lemma, p) in by_lemma), None)
		check(bool(found), f"{lemma} [{pos}] missing")
		if not found:
			continue
		word = found[0]
		for fact in row["facts"].split() if row["facts"] != "-" else []:
			name, value = fact.split("=")
			if name == "g":
				check(word["gender"] == GENDERS[value], f"{lemma}: gender {word['gender']}, expected {GENDERS[value]}")
			elif name == "a" and pos == "noun":
				check(word["animate"] == (value == "y"), f"{lemma}: animate {word['animate']}, expected {value == 'y'}")
			elif name == "a":
				check(word["aspect"] == ASPECTS[value], f"{lemma}: aspect {word['aspect']}, expected {ASPECTS[value]}")
		for pair in row["forms"].split() if row["forms"] != "-" else []:
			slot, form = pair.split("=")
			check(has_form(word, slot, stressed(form)), f"{lemma}: no {slot} {stressed(form)} (has {[f['form'] for f in word['forms'] if FORM_SLOTS[slot] <= set(f['tags'])]})")
		if row["gloss"] != "-":
			gloss = " | ".join(s["gloss"].lower() for s in word["senses"])
			check(any(re.search(rf"\b{re.escape(g)}", gloss) for g in row["gloss"].split(",")), f"{lemma}: glosses {gloss[:150]!r}, expected one of {row['gloss']}")
	return failures, checks, passed


def defects(doc: dict, morph) -> dict[str, list[str]]:
	words = doc["words"]
	issues: dict[str, list[str]] = defaultdict(list)
	sentences_of = defaultdict(list)
	for s in doc["sentences"]:
		for x in s["words"]:
			sentences_of[x["word"]].append(s)
	same_spelling = Counter((fold(w["lemma"]), w["pos"]) for w in words)

	def lemmas_of(text: str) -> set[str]:
		return {fold(p.normal_form) for p in morph.parse(fold(text))}

	for w in words:
		lemma, pos, tag = w["lemma"], w["pos"], f"{w['lemma']} [{w['pos']} #{w['frequencyRank']}]"
		if not re.fullmatch(r"[а-яёА-ЯЁ́̀]+(?:-[а-яёА-ЯЁ́̀]+)*", lemma):
			issues["headword: not a plain Cyrillic word"].append(tag)
		if syllables(lemma) >= 2 and STRESS not in lemma and "ё" not in lemma.lower() and "-" not in lemma:
			issues["headword: no stress mark"].append(tag)
		if syllables(lemma) == 1 and STRESS in lemma:
			issues["headword: stress mark on one syllable"].append(tag)
		if same_spelling[(fold(lemma), pos)] > 1:
			issues["headword: homographs (check both belong)"].append(tag)
		if pos == "noun" and not w["gender"]:
			issues["noun: no gender"].append(tag)
		if pos == "noun" and w["animate"] is None:
			issues["noun: no animacy"].append(tag)
		if pos == "verb" and not w["aspect"]:
			issues["verb: no aspect"].append(tag)
		if pos in {"noun", "verb", "adj"} and not w["forms"]:
			issues[f"{pos}: no forms"].append(tag)
		known = fold(lemma) in lemmas_of(lemma)
		for f in w["forms"]:
			text = f["form"]
			if re.search(r"[^а-яёА-ЯЁ́̀ -]", text):
				issues["form: stray characters"].append(f"{tag}: {text!r}")
			if any(syllables(t) == 1 and STRESS in t for t in text.split()):
				issues["form: stress mark on one syllable"].append(f"{tag}: {text}")
			# Suppletive comparatives and imperatives (лу́чше, поезжа́й) are
			# filed under other lemmas in OpenCorpora and are kept on purpose.
			suppletive = {"comparative", "superlative", "imperative"} & set(f["tags"])
			if known and " " not in text and not suppletive and fold(lemma) not in lemmas_of(text):
				issues["form: not a form of the lemma (OpenCorpora)"].append(f"{tag}: {text} {'+'.join(f['tags'])}")
		if not w["senses"]:
			issues["sense: none"].append(tag)
		for s in w["senses"]:
			if not s["gloss"].strip():
				issues["sense: empty gloss"].append(tag)
			elif re.search(r"\([a-zʹ' ]*[čšžěʹ][a-zčšžěʹ' ]*\)", s["gloss"]):
				issues["sense: romanisation in gloss"].append(f"{tag}: {s['gloss']}")
		if not sentences_of.get(w["key"]) and not w["examples"]:
			issues["sentences: none"].append(tag)
		for s in sentences_of.get(w["key"], []) + w["examples"]:
			for t in re.findall(r"[а-яёА-ЯЁ́]+(?:-[а-яёА-ЯЁ́]+)*", s["ru"]):
				if any(part.count(STRESS) > 1 for part in t.split("-")):
					issues["sentence: more than one stress mark in a word"].append(f"{tag}: {s['ru']}")
					break
			for t in re.findall(r"[а-яёА-ЯЁ́]+(?:-[а-яёА-ЯЁ́]+)*", s["ru"]):
				if syllables(t) == 1 and STRESS in t and fold(t) not in PROCLITICS:
					issues["sentence: stress mark on one syllable"].append(f"{tag}: {s['ru']}")
					break
	return issues


def agreement(words: list[dict], morph) -> tuple[Counter, dict[str, list[str]]]:
	"""Our headword facts against OpenRussian and OpenCorpora."""
	openrussian = defaultdict(list)
	with gzip.open(SEED / ".cache" / "openrussian.jsonl.gz", "rt", encoding="utf-8") as lines:
		for line in lines:
			row = json.loads(line)
			openrussian[fold(row["accented"].replace("'", ""))].append(row)
	stats: Counter = Counter()
	diffs: dict[str, list[str]] = defaultdict(list)
	gender_code = {"masculine": "m", "feminine": "f", "neuter": "n"}
	for w in words:
		tag = f"{w['lemma']} [{w['pos']} #{w['frequencyRank']}]"
		kind = {"noun": "nouns", "verb": "verbs", "adj": "adjectives"}.get(w["pos"], "others")
		rows = [r for r in openrussian.get(fold(w["lemma"]), []) if r["kind"] == kind]
		if not rows:
			stats["not in OpenRussian"] += 1
			continue
		accents = {r["accented"].replace("'", STRESS).lower() for r in rows}
		if syllables(w["lemma"]) >= 2 and "ё" not in w["lemma"].lower():
			ok = w["lemma"].lower() in accents
			stats[f"stress {'agrees' if ok else 'differs'}"] += 1
			if not ok:
				diffs["stress differs from OpenRussian"].append(f"{tag}: OpenRussian {sorted(accents)}")
		row = rows[0]
		if w["pos"] == "noun" and row.get("gender") in ("m", "f", "n") and w["gender"]:
			ok = gender_code.get(w["gender"]) == row["gender"] or w["gender"] == "common"
			stats[f"gender {'agrees' if ok else 'differs'}"] += 1
			if not ok:
				diffs["gender differs from OpenRussian"].append(f"{tag}: ours {w['gender']}, OpenRussian {row['gender']}")
		if w["pos"] == "verb" and row.get("aspect") and w["aspect"]:
			theirs = {"imperfective": "imperfective", "perfective": "perfective", "both": "biaspectual"}.get(row["aspect"])
			ok = theirs == w["aspect"]
			stats[f"aspect {'agrees' if ok else 'differs'}"] += 1
			if not ok:
				diffs["aspect differs from OpenRussian"].append(f"{tag}: ours {w['aspect']}, OpenRussian {row['aspect']}")
		if w["pos"] == "noun" and row.get("animate") in ("0", "1") and w["animate"] is not None:
			ok = w["animate"] == (row["animate"] == "1")
			stats[f"animacy {'agrees' if ok else 'differs'}"] += 1
			if not ok:
				diffs["animacy differs from OpenRussian"].append(f"{tag}: ours {w['animate']}, OpenRussian {row['animate']}")
	return stats, diffs


RNC_POS = {"s": "noun", "v": "verb", "a": "adj", "adv": "adv", "spro": "pron", "apro": "pron", "advpro": "adv", "pr": "prep", "conj": "conj", "part": "part", "intj": "intj", "num": "num", "anum": "adj", "praedic": "pred", "praedpro": "pron"}


def coverage(words: list[dict], path: str) -> list[str]:
	"""Lemmas common in the reference list that the seed doesn't have."""
	ours = {(fold(w["lemma"]), w["pos"]) for w in words}
	ours_any = {fold(w["lemma"]) for w in words}
	rows = []
	with open(path, encoding="utf-8") as f:
		for row in csv.DictReader(f, delimiter="\t"):
			rows.append((float(row["Freq(ipm)"]), row["Lemma"], row["PoS"]))
	rows.sort(reverse=True)
	missing, out = [], []
	for n in (500, 1000, 2000, 5000):
		top = rows[:n]
		have = sum(1 for _, lemma, pos in top if fold(lemma) in ours_any)
		out.append(f"- top {n} reference lemmas present (any part of speech): {have / n:.1%}")
	for ipm, lemma, pos in rows[:3000]:
		if fold(lemma) not in ours_any:
			missing.append(f"{lemma} ({pos}, {ipm} ipm)")
	out.append(f"\nMissing from the top 3,000 ({len(missing)}): " + ", ".join(missing[:150]))
	partial = [f"{lemma} ({pos})" for _, lemma, pos in rows[:2000] if fold(lemma) in ours_any and (fold(lemma), RNC_POS.get(pos, pos)) not in ours and RNC_POS.get(pos) in ("noun", "verb", "adj", "adv")]
	out.append(f"\nIn the top 2,000 with a part of speech we don't have ({len(partial)}): " + ", ".join(partial[:80]))
	return out


def main() -> None:
	parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
	parser.add_argument("--strict", action="store_true")
	args = parser.parse_args()
	doc = json.loads(CONTENT.read_text(encoding="utf-8"))
	words = doc["words"]
	morph = pymorphy3.MorphAnalyzer()

	failures, checks, passed = score_gold(words, GOLD.read_text(encoding="utf-8").splitlines())
	issues = defects(doc, morph)
	# OpenRussian is only on disk when the snapshots were pulled (CI reuses a
	# cached build without them).
	stats, diffs = agreement(words, morph) if (SEED / ".cache" / "openrussian.jsonl.gz").exists() else (Counter(), {})
	with_sentences = len({x["word"] for s in doc["sentences"] for x in s["words"]})

	out = ["# Seed quality report", ""]
	out.append(f"{len(words)} words, {len(doc['sentences'])} sentences ({with_sentences} words have one), {len(doc['roots'])} roots, {len(doc['collections'])} collections.")
	out += ["", f"## Gold set: {passed}/{checks} checks pass ({passed / checks:.1%})", ""]
	out += [f"- {f}" for f in failures] or ["All pass."]
	out += ["", "## Defects", "", "| defect | count |", "|---|---|"]
	out += [f"| {k} | {len(v)} |" for k, v in sorted(issues.items(), key=lambda kv: -len(kv[1]))]
	out += ["", "## Agreement with OpenRussian", ""]
	out += [f"- {k}: {n}" for k, n in sorted(stats.items())]
	if os.environ.get("RNC_FREQ"):
		out += ["", "## Coverage against the RNC frequency dictionary (check only)", ""]
		out += coverage(words, os.environ["RNC_FREQ"])
	for title, items in [*sorted(issues.items(), key=lambda kv: -len(kv[1])), *sorted(diffs.items())]:
		out += ["", f"### {title} ({len(items)})", ""]
		out += [f"- {x}" for x in items[:EXAMPLES]]
	OUT.write_text("\n".join(out) + "\n", encoding="utf-8")
	print(f"gold {passed}/{checks} ({passed / checks:.1%}); report in {OUT}", file=sys.stderr)
	if args.strict and passed / checks < GOLD_MIN:
		sys.exit(1)


if __name__ == "__main__":
	main()
