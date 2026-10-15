import { describe, expect, it } from "vitest";

import { formsTables } from "./forms";

describe("formsTables", () => {
  it("lays out a noun's cases by number", () => {
    const [table] = formsTables("noun", [
      { form: "кни́га", tags: ["nominative", "singular"] },
      { form: "кни́ги", tags: ["nominative", "plural"] },
      { form: "кни́гу", tags: ["accusative", "singular"] },
    ]);
    expect(table?.columns).toEqual(["Singular", "Plural"]);
    expect(table?.rows).toEqual([
      { cells: ["кни́га", "кни́ги"], label: "Nominative" },
      { cells: ["кни́гу", ""], label: "Accusative" },
    ]);
  });

  it("uses gender columns for adjectives", () => {
    const [table] = formsTables("adj", [
      { form: "но́вый", tags: ["masculine", "nominative", "singular"] },
      { form: "но́вая", tags: ["feminine", "nominative", "singular"] },
      { form: "но́вые", tags: ["nominative", "plural"] },
    ]);
    expect(table?.columns).toEqual(["Masc.", "Fem.", "Plural"]);
    expect(table?.rows[0]?.cells).toEqual(["но́вый", "но́вая", "но́вые"]);
  });

  it("conjugates verbs", () => {
    const tables = formsTables("verb", [
      { form: "чита́ю", tags: ["first-person", "present", "singular"] },
      { form: "чита́ют", tags: ["plural", "present", "third-person"] },
      { form: "чита́л", tags: ["masculine", "past", "singular"] },
      { form: "чита́й", tags: ["imperative", "singular"] },
    ]);
    expect(tables.map((t) => t.title)).toEqual([
      "Present",
      "Past",
      "Imperative",
    ]);
    expect(tables[0]?.rows).toEqual([
      { cells: ["чита́ю", ""], label: "я / мы" },
      { cells: ["", "чита́ют"], label: "он / они" },
    ]);
  });

  it("falls back to a list", () => {
    expect(
      formsTables("adv", [{ form: "лу́чше", tags: ["comparative"] }])
    ).toEqual([
      {
        columns: ["Form"],
        rows: [{ cells: ["лу́чше"], label: "comparative" }],
        title: "Forms",
      },
    ]);
  });
});
