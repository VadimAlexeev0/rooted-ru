import { shortGloss } from "@rooted-ru/content";
import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";

let cookie = "";

function rpc(pathname: string, json: unknown, withSession = true) {
  return exports.default.fetch(`${BASE}/rpc/${pathname}`, {
    body: JSON.stringify({ json }),
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      ...(withSession ? { Cookie: cookie } : {}),
    },
    method: "POST",
  });
}

async function call(pathname: string, json: unknown = {}) {
  const response = await rpc(pathname, json);
  expect(response.status).toBe(200);
  const body = (await response.json()) as { json: unknown };
  return body.json as never;
}

async function searchSlugs(query: string) {
  const words = (await call("words/search", { query })) as { slug: string }[];
  return words.map((word) => word.slug);
}

beforeAll(async () => {
  const statements = buildSeedSql(fixtureContent(), credits, {
    approve: true,
    run: "test",
  });
  await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));

  const signIn = await exports.default.fetch(
    `${BASE}/api/auth/sign-in/anonymous`,
    {
      body: "{}",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      method: "POST",
    }
  );
  cookie = signIn.headers
    .getSetCookie()
    .map((value: string) => value.split(";")[0])
    .join("; ");
});

describe("content procedures", () => {
  it("need a session", async () => {
    const response = await rpc("words/get", { slug: "kniga" }, false);
    expect(response.status).toBe(401);
  });

  it("return word detail", async () => {
    const kniga = await call("words/get", { slug: "kniga" });
    expect(kniga).toMatchObject({
      aspectPartners: [],
      gender: "feminine",
      lemma: "кни́га",
      pos: "noun",
      senses: [{ gloss: "book", labels: [] }],
      translit: "kniga",
    });
    expect(kniga).toHaveProperty("forms.length", 3);
    expect(kniga).toHaveProperty("examples.0.ru", "Я чита́ю кни́гу.");
  });

  it("link aspect partners both ways", async () => {
    const chitat = await call("words/get", { slug: "chitat" });
    expect(chitat).toMatchObject({
      aspectPartners: [{ lemma: "прочита́ть", slug: "prochitat" }],
    });
  });

  it("show the root family", async () => {
    const vykhod = await call("words/get", { slug: "vykhod" });
    expect(vykhod).toMatchObject({
      examples: [{ en: "Where is the exit?", source: "Tatoeba" }],
      roots: [
        {
          alternants: ["ход", "хож", "хаж"],
          family: [{ lemma: "ходи́ть", slug: "khodit" }],
          root: "ход",
        },
      ],
    });
  });

  it("hide words that aren't approved", async () => {
    const response = await rpc("words/get", { slug: "moskva" });
    expect(response.status).toBe(404);
  });

  it("search Russian, romanised Russian and English", async () => {
    expect(await searchSlugs("Кни́гу")).toEqual(["kniga"]);
    expect(await searchSlugs("чита")).toEqual(["chitat"]);
    expect(await searchSlugs("kniga")).toEqual(["kniga"]);
    expect(await searchSlugs("book")).toEqual(["kniga"]);
    expect(await searchSlugs("read")).toEqual(["chitat", "prochitat"]);
    expect(await searchSlugs("замок")).toEqual(["zamok", "zamok-2"]);
    expect(await searchSlugs("Москва")).toEqual([]);
    expect(await searchSlugs("?!")).toEqual([]);
  });

  it("give each search result its own word's gloss", async () => {
    // Regression: the gloss subquery once bound to sense.id instead of the
    // word's id, so results showed another word's meaning.
    for (const query of ["read", "zamok", "exit", "walk"]) {
      // oxlint-disable-next-line no-await-in-loop -- a few small queries
      const results = (await call("words/search", { query })) as {
        gloss: string | null;
        slug: string;
      }[];
      for (const result of results) {
        // oxlint-disable-next-line no-await-in-loop
        const detail = (await call("words/get", { slug: result.slug })) as {
          senses: { gloss: string }[];
        };
        const first = detail.senses[0]?.gloss;
        expect(result.gloss).toBe(first ? shortGloss(first) : null);
      }
    }
  });

  it("list and open collections", async () => {
    const list = await call("collections/list");
    expect(list).toEqual([
      expect.objectContaining({ slug: "books", title: "Books", wordCount: 3 }),
    ]);
    const books = await call("collections/get", { slug: "books" });
    expect(books).toHaveProperty("words.0.slug", "kniga");
  });

  it("list sources and licences without a session", async () => {
    const response = await rpc("sources/list", {}, false);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { json: { id: string }[] };
    expect(body.json.map((source) => source.id)).toContain("tatoeba");
  });
});
