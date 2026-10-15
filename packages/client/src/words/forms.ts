// Turns a word's tagged forms (wiktextract tags, see seed/README.md) into
// the tables word detail shows (product spec §7.5): a case table for nouns,
// adjectives and pronouns, conjugation for verbs, and a plain list for the
// rest. Pure, so web and native lay out the same table.

export interface TaggedForm {
  form: string;
  tags: string[];
}

export interface FormsTable {
  title: string;
  columns: string[];
  rows: { label: string; cells: string[] }[];
}

const CASES = [
  ["nominative", "Nominative"],
  ["genitive", "Genitive"],
  ["dative", "Dative"],
  ["accusative", "Accusative"],
  ["instrumental", "Instrumental"],
  ["prepositional", "Prepositional"],
] as const;

const DECLENSION_COLUMNS = [
  ["masculine", "Masc."],
  ["feminine", "Fem."],
  ["neuter", "Neut."],
  ["singular", "Singular"],
  ["plural", "Plural"],
] as const;

const PERSONS = [
  ["first-person", "я / мы"],
  ["second-person", "ты / вы"],
  ["third-person", "он / они"],
] as const;

const has = (form: TaggedForm, ...tags: string[]) =>
  tags.every((tag) => form.tags.includes(tag));

const join = (forms: TaggedForm[]) =>
  [...new Set(forms.map((f) => f.form))].join(", ");

/** The column a declined form belongs in: gender beats number (adjectives). */
function declensionColumn(form: TaggedForm): string | null {
  if (form.tags.includes("plural")) {
    return "plural";
  }
  for (const [tag] of DECLENSION_COLUMNS) {
    if (form.tags.includes(tag)) {
      return tag;
    }
  }
  return null;
}

function declension(forms: TaggedForm[]): FormsTable | null {
  const cased = forms.filter((f) =>
    CASES.some(([tag]) => f.tags.includes(tag))
  );
  if (cased.length === 0) {
    return null;
  }
  const columns = DECLENSION_COLUMNS.filter(([tag]) =>
    cased.some((f) => declensionColumn(f) === tag)
  );
  // Adjectives list feminine/neuter forms as singular too; keep gender columns.
  const shown = columns.some(([tag]) => tag === "masculine")
    ? columns.filter(([tag]) => tag !== "singular")
    : columns;
  return {
    columns: shown.map(([, label]) => label),
    rows: CASES.flatMap(([caseTag, label]) => {
      const cells = shown.map(([column]) =>
        join(
          cased.filter(
            (f) => f.tags.includes(caseTag) && declensionColumn(f) === column
          )
        )
      );
      return cells.some(Boolean) ? [{ cells, label }] : [];
    }),
    title: "Cases",
  };
}

function conjugation(forms: TaggedForm[]): FormsTable[] {
  const tables: FormsTable[] = [];
  for (const tense of ["present", "future"] as const) {
    const rows = PERSONS.flatMap(([person, label]) => {
      const cells = ["singular", "plural"].map((number) =>
        join(forms.filter((f) => has(f, tense, person, number)))
      );
      return cells.some(Boolean) ? [{ cells, label }] : [];
    });
    if (rows.length > 0) {
      tables.push({
        columns: ["Singular", "Plural"],
        rows,
        title: tense === "present" ? "Present" : "Future",
      });
    }
  }
  const past = [
    ["masculine", "он"],
    ["feminine", "она"],
    ["neuter", "оно"],
    ["plural", "они"],
  ].flatMap(([tag = "", label = ""]) => {
    const cell = join(forms.filter((f) => has(f, "past", tag)));
    return cell ? [{ cells: [cell], label }] : [];
  });
  if (past.length > 0) {
    tables.push({ columns: ["Past"], rows: past, title: "Past" });
  }
  const imperative = ["singular", "plural"].flatMap((number) => {
    const cell = join(forms.filter((f) => has(f, "imperative", number)));
    return cell
      ? [{ cells: [cell], label: number === "singular" ? "ты" : "вы" }]
      : [];
  });
  if (imperative.length > 0) {
    tables.push({
      columns: ["Imperative"],
      rows: imperative,
      title: "Imperative",
    });
  }
  return tables;
}

export function formsTables(pos: string, forms: TaggedForm[]): FormsTable[] {
  if (forms.length === 0) {
    return [];
  }
  if (pos === "verb") {
    const tables = conjugation(forms);
    if (tables.length > 0) {
      return tables;
    }
  } else {
    const table = declension(forms);
    if (table) {
      return [table];
    }
  }
  return [
    {
      columns: ["Form"],
      rows: forms.map((f) => ({ cells: [f.form], label: f.tags.join(" ") })),
      title: "Forms",
    },
  ];
}
