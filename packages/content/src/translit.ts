import { stripStress } from "./stress";

// A simple, readable romanisation for display (close to BGN/PCGN without
// diacritics), e.g. щи → shchi, ёж → yozh, новый → novyy.
const TABLE: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "kh",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "shch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
  ё: "yo",
};

/** Romanises Russian text for display. Stress marks are dropped. */
export function transliterate(text: string): string {
  let out = "";
  for (const char of stripStress(text)) {
    const lower = char.toLowerCase();
    const latin = TABLE[lower];
    if (latin === undefined) {
      out += char;
    } else if (char !== lower && latin.length > 0) {
      out += latin[0]?.toUpperCase() + latin.slice(1);
    } else {
      out += latin;
    }
  }
  return out;
}
