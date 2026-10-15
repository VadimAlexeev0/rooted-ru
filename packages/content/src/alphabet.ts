// The Cyrillic alphabet in six short lessons (product spec §7.1.1), grouped by
// how the letters relate to English: familiar first, then false friends, then
// new shapes and new sounds. Each lesson ends with real words built only from
// letters met so far. Shared by web and native; no I/O.

export interface Letter {
  upper: string;
  lower: string;
  /** How it sounds, in plain English terms. */
  sound: string;
  example: { ru: string; en: string };
}

export interface AlphabetLesson {
  title: string;
  note: string;
  letters: Letter[];
  /** Words spelled only with letters from this and earlier lessons. */
  words: { ru: string; en: string }[];
}

const letter = (
  pair: string,
  sound: string,
  ru: string,
  en: string
): Letter => ({
  example: { en, ru },
  lower: pair.slice(1),
  sound,
  upper: pair.slice(0, 1),
});

export const ALPHABET: readonly AlphabetLesson[] = [
  {
    letters: [
      letter("Аа", "a as in father", "ма́ма", "mum"),
      letter("Ее", "ye as in yes", "нет", "no"),
      letter("Кк", "k as in kite", "кот", "cat"),
      letter("Мм", "m as in mother", "мо́ре", "sea"),
      letter("Оо", "o as in more, when stressed", "он", "he"),
      letter("Тт", "t as in top", "там", "there"),
    ],
    note: "They look like English letters and sound much like them too.",
    title: "Old friends",
    words: [
      { en: "mum", ru: "ма́ма" },
      { en: "cat", ru: "кот" },
      { en: "there", ru: "там" },
    ],
  },
  {
    letters: [
      letter("Вв", "v as in van", "вот", "here is"),
      letter("Нн", "n as in no", "нос", "nose"),
      letter("Рр", "a rolled r", "рот", "mouth"),
      letter("Сс", "s as in sun", "сок", "juice"),
      letter("Уу", "oo as in moon", "у́тро", "morning"),
      letter("Хх", "ch as in Scottish loch", "хор", "choir"),
    ],
    note: "Familiar shapes, different sounds. Р is r, not p; Н is n, not h.",
    title: "False friends",
    words: [
      { en: "nose", ru: "нос" },
      { en: "juice", ru: "сок" },
      { en: "hand", ru: "рука́" },
    ],
  },
  {
    letters: [
      letter("Бб", "b as in bat", "брат", "brother"),
      letter("Гг", "g as in go", "год", "year"),
      letter("Дд", "d as in dog", "дом", "house"),
      letter("Зз", "z as in zoo", "зонт", "umbrella"),
      letter("Ии", "ee as in meet", "и́мя", "name"),
      letter("Лл", "l as in lamp", "ла́мпа", "lamp"),
    ],
    note: "New shapes for sounds you already make.",
    title: "New shapes",
    words: [
      { en: "house", ru: "дом" },
      { en: "brother", ru: "брат" },
      { en: "year", ru: "год" },
    ],
  },
  {
    letters: [
      letter("Пп", "p as in pen", "па́па", "dad"),
      letter("Фф", "f as in fun", "фильм", "film"),
      letter("Ээ", "e as in bed", "э́то", "this"),
      letter("Юю", "yu as in you", "юг", "south"),
      letter("Яя", "ya as in yard", "я", "I"),
      letter("Ёё", "yo as in yonder, always stressed", "ёж", "hedgehog"),
    ],
    note: "Ю, Я and Ё add a y sound in front of a vowel.",
    title: "More new shapes",
    words: [
      { en: "dad", ru: "па́па" },
      { en: "this", ru: "э́то" },
      { en: "I", ru: "я" },
    ],
  },
  {
    letters: [
      letter("Жж", "s as in pleasure", "жена́", "wife"),
      letter("Цц", "ts as in cats", "центр", "centre"),
      letter("Чч", "ch as in chips", "чай", "tea"),
      letter("Шш", "sh as in shop", "шко́ла", "school"),
      letter("Щщ", "a long, soft shsh", "щи", "cabbage soup"),
      letter("Ыы", "i as in bit, said further back", "сыр", "cheese"),
    ],
    note: "Sounds English spells with two letters, and one it doesn't have.",
    title: "New sounds",
    words: [
      { en: "wife", ru: "жена́" },
      { en: "school", ru: "шко́ла" },
      { en: "cheese", ru: "сыр" },
    ],
  },
  {
    letters: [
      letter("Йй", "y as in boy", "мой", "my"),
      letter("Ьь", "soft sign: softens the letter before it", "мать", "mother"),
      letter(
        "Ъъ",
        "hard sign: a tiny break before a y sound",
        "подъе́зд",
        "entrance"
      ),
    ],
    note: "Й is a short y. The two signs make no sound of their own.",
    title: "Short y and the signs",
    words: [
      { en: "my", ru: "мой" },
      { en: "mother", ru: "мать" },
      { en: "entrance", ru: "подъе́зд" },
    ],
  },
];
