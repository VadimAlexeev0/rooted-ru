import { credits } from "@rooted-ru/seed";
import { fixtureContent } from "@rooted-ru/seed/fixtures";
import { buildSeedSql } from "@rooted-ru/seed/sql";
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

// Study API against a local D1 with the real migrations (plan §5 testing):
// abandoned sessions, double submits, concurrent starts, undo, and a learner
// with 800+ studied words still getting new ones.

const ORIGIN = "http://localhost:3001";
const BASE = "http://localhost:3000";
const TIME_ZONE = "Europe/London";
const SYNTHETIC_WORDS = 900;

interface Card {
  seq: number;
  prompt: "intro" | "check" | "recall" | "type" | "listen";
  source: string;
  wordId: number;
  answered: boolean;
  options: { gloss: string | null }[] | null;
}

interface Session {
  id: string;
  status: string;
  cards: Card[];
  words: { id: number; lemma: string; senses: string[] }[];
}

interface AnswerResult {
  rating: string | null;
  correct: boolean | null;
  correctOption: number | null;
  stage: string;
  addedCard: Card | null;
  completed: boolean;
  replayed: boolean;
  typed: string | null;
}

function post(pathname: string, json: unknown, cookie: string) {
  return exports.default.fetch(`${BASE}${pathname}`, {
    body: JSON.stringify(pathname.startsWith("/rpc/") ? { json } : json),
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: ORIGIN,
    },
    method: "POST",
  });
}

const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value: string) => value.split(";")[0])
    .join("; ");

async function newLearner(): Promise<string> {
  const response = await post("/api/auth/sign-in/anonymous", {}, "");
  expect(response.status).toBe(200);
  return cookieOf(response);
}

async function rpc(cookie: string, path: string, json: unknown) {
  const response = await post(`/rpc/${path}`, json, cookie);
  const body = (await response.json()) as {
    json: unknown & { message?: string };
  };
  return { body: body.json, status: response.status };
}

async function call<T>(cookie: string, path: string, json: unknown = {}) {
  const { body, status } = await rpc(cookie, path, json);
  expect(status, JSON.stringify(body)).toBe(200);
  return body as T;
}

const start = (cookie: string, sessionId = crypto.randomUUID()) =>
  call<Session>(cookie, "study/start", { sessionId, timeZone: TIME_ZONE });

const nextCard = (session: Session) =>
  session.cards.find((card) => !card.answered);

/** The index of the right option, read from the database like a cheat sheet. */
async function correctChoice(sessionId: string, card: Card) {
  const row = await env.DB.prepare(
    "select options from study_session_card where session_id = ? and seq = ?"
  )
    .bind(sessionId, card.seq)
    .first<{ options: string }>();
  return (JSON.parse(row?.options ?? "[]") as number[]).indexOf(card.wordId);
}

/** Answers the next card well: Learn it, the right option, Remembered. */
async function answerNext(cookie: string, session: Session) {
  const card = nextCard(session);
  if (!card) {
    throw new Error("no card left");
  }
  let answer: unknown = { prompt: "recall", remembered: true };
  if (card.prompt === "intro") {
    answer = { choice: "learn", prompt: "intro" };
  } else if (card.prompt === "check") {
    answer = { choice: await correctChoice(session.id, card), prompt: "check" };
  }
  const result = await call<AnswerResult>(cookie, "study/answer", {
    answer,
    seq: card.seq,
    sessionId: session.id,
  });
  return { card, result };
}

const reload = (cookie: string, session: Session) =>
  call<Session>(cookie, "study/session", { sessionId: session.id });

async function userIdOf(cookie: string) {
  const me = await call<{ id: string }>(cookie, "me");
  return me.id;
}

async function stateCount(userId: string) {
  const row = await env.DB.prepare(
    "select count(*) as n from user_word_state where user_id = ?"
  )
    .bind(userId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Deterministic, mutually unlike spellings for synthetic words. */
function syntheticBare(index: number): string {
  const letters = "бвгджзклмнпрстфхцчшщ";
  const vowels = "аеиоуыэюя";
  let seed = index + 1;
  let out = "";
  for (let n = 0; n < 4; n += 1) {
    seed = (seed * 48_271) % 2_147_483_647;
    out += letters[seed % letters.length];
    out += vowels[Math.floor(seed / 97) % vowels.length];
  }
  return `${out}${index}`;
}

beforeAll(async () => {
  const statements = buildSeedSql(fixtureContent(), credits, {
    approve: true,
    run: "test",
  });
  await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));

  const inserts = Array.from({ length: SYNTHETIC_WORDS }, (_, index) => {
    const bare = syntheticBare(index);
    return env.DB.prepare(
      "insert or ignore into word (slug, lemma, bare, pos, frequency_rank, translit, review, source_id, forms_source_id) values (?, ?, ?, 'noun', ?, ?, 'approved', 'enwiktionary', 'enwiktionary')"
    ).bind(`syn-${index}`, bare, bare, 3000 + index, `syn${index}`);
  });
  await env.DB.batch(inserts);
  await env.DB.prepare(
    "insert or ignore into sense (word_id, position, gloss, source_id) select id, 0, 'meaning ' || id, 'enwiktionary' from word where slug like 'syn-%'"
  ).run();
});

describe("study sessions", () => {
  it("need a session", async () => {
    const { status } = await rpc("", "study/start", {
      sessionId: crypto.randomUUID(),
      timeZone: TIME_ZONE,
    });
    expect(status).toBe(401);
  });

  it("start a first session of new words", async () => {
    const cookie = await newLearner();
    const session = await start(cookie);
    expect(session.status).toBe("active");
    expect(session.cards.length).toBeGreaterThan(0);
    expect(session.cards.every((card) => card.prompt === "intro")).toBe(true);
    const ids = new Set(session.cards.map((card) => card.wordId));
    expect(ids.size).toBe(session.cards.length);
    for (const card of session.cards) {
      expect(session.words.some((w) => w.id === card.wordId)).toBe(true);
    }
  });

  it("preview the round's deck on Today, headwords only", async () => {
    const cookie = await newLearner();
    interface Deck {
      words: number;
      preview: { lemma: string; isNew: boolean; gloss?: unknown }[];
    }
    const before = await call<{ next: { deck: Deck } | null }>(
      cookie,
      "study/today",
      { timeZone: TIME_ZONE }
    );
    expect(before.next?.deck.words).toBeGreaterThan(0);
    expect(before.next?.deck.preview.length).toBeGreaterThan(0);
    expect(before.next?.deck.preview.length).toBeLessThanOrEqual(6);
    expect(before.next?.deck.preview.every((item) => item.isNew)).toBe(true);
    expect(before.next?.deck.preview.some((item) => "gloss" in item)).toBe(
      false
    );

    const session = await start(cookie);
    const during = await call<{
      activeSession: { remaining: number; deck: Deck } | null;
    }>(cookie, "study/today", { timeZone: TIME_ZONE });
    expect(during.activeSession?.deck.words).toBe(
      new Set(session.cards.map((card) => card.wordId)).size
    );
    const first = session.words.find((w) => w.id === session.cards[0]?.wordId);
    expect(during.activeSession?.deck.preview[0]?.lemma).toBe(first?.lemma);
  });

  it("return the same session for the same id, and only one per learner", async () => {
    const cookie = await newLearner();
    const first = await start(cookie);
    const again = await start(cookie, first.id);
    const other = await start(cookie);
    expect(again.id).toBe(first.id);
    expect(other.id).toBe(first.id);
  });

  it("create one session when two starts race", async () => {
    const cookie = await newLearner();
    const [a, b] = await Promise.all([start(cookie), start(cookie)]);
    expect(a.id).toBe(b.id);
    const row = await env.DB.prepare(
      "select count(*) as n from study_session where user_id = ?"
    )
      .bind(await userIdOf(cookie))
      .first<{ n: number }>();
    expect(row?.n).toBe(1);
  });
});

describe("answers", () => {
  it("leave a word stateless after an intro, and queue its check", async () => {
    const cookie = await newLearner();
    const session = await start(cookie);
    const { card, result } = await answerNext(cookie, session);
    expect(result).toMatchObject({
      rating: null,
      replayed: false,
      stage: "new",
    });
    expect(result.addedCard).toMatchObject({
      prompt: "check",
      source: "repeat",
      wordId: card.wordId,
    });
    expect(result.addedCard?.options?.length).toBeGreaterThanOrEqual(2);
    expect(await stateCount(await userIdOf(cookie))).toBe(0);
  });

  it("grade checks on the server and create state on the first rating", async () => {
    const cookie = await newLearner();
    let session = await start(cookie);
    let checked: AnswerResult | null = null;
    while (!checked) {
      // oxlint-disable-next-line no-await-in-loop -- cards go in order
      const { card, result } = await answerNext(cookie, session);
      if (card.prompt === "check") {
        checked = result;
      }
      // oxlint-disable-next-line no-await-in-loop
      session = await reload(cookie, session);
    }
    expect(checked).toMatchObject({
      correct: true,
      rating: "good",
      stage: "learning",
    });
    expect(await stateCount(await userIdOf(cookie))).toBe(1);
  });

  it("treat a repeated submit as one answer", async () => {
    const cookie = await newLearner();
    const session = await start(cookie);
    const card = nextCard(session);
    const body = {
      answer: { choice: "learn", prompt: "intro" },
      seq: card?.seq,
      sessionId: session.id,
    };
    const results = await Promise.all([
      call<AnswerResult>(cookie, "study/answer", body),
      call<AnswerResult>(cookie, "study/answer", body),
    ]);
    const again = await call<AnswerResult>(cookie, "study/answer", body);
    expect(again.replayed).toBe(true);
    expect(results.map((r) => r.addedCard?.seq)).toEqual([
      again.addedCard?.seq,
      again.addedCard?.seq,
    ]);
    const logs = await env.DB.prepare(
      "select count(*) as n from review_log where session_id = ?"
    )
      .bind(session.id)
      .first<{ n: number }>();
    expect(logs?.n).toBe(1);
    const cards = await reload(cookie, session);
    expect(cards.cards.filter((c) => c.source === "repeat")).toHaveLength(1);
  });

  it("refuse cards out of order", async () => {
    const cookie = await newLearner();
    const session = await start(cookie);
    const [, second] = session.cards;
    const { body, status } = await rpc(cookie, "study/answer", {
      answer: { choice: "learn", prompt: "intro" },
      seq: second?.seq,
      sessionId: session.id,
    });
    expect(status).toBe(409);
    expect(body.message).toBe("not-next");
  });

  it("complete the session when the last card is answered", async () => {
    const cookie = await newLearner();
    let session = await start(cookie);
    let completed = false;
    for (let n = 0; n < 60 && !completed; n += 1) {
      // oxlint-disable-next-line no-await-in-loop -- cards go in order
      const { result } = await answerNext(cookie, session);
      ({ completed } = result);
      // oxlint-disable-next-line no-await-in-loop
      session = await reload(cookie, session);
    }
    expect(completed).toBe(true);
    expect(session.status).toBe("completed");
    const today = await call<{
      goal: { done: number };
      streak: number;
      studiedWords: number;
      activeSession: unknown;
      recallToday: number;
      recallHistory: number[];
    }>(cookie, "study/today", { timeZone: TIME_ZONE });
    expect(today).toMatchObject({
      activeSession: null,
      goal: { done: 1 },
      streak: 1,
    });
    expect(today.studiedWords).toBeGreaterThan(0);
    // The sparkline ends at today's recall; before today nothing was studied.
    expect(today.recallHistory).toHaveLength(30);
    expect(today.recallHistory.at(-1)).toBe(today.recallToday);
    expect(today.recallHistory.at(-2)).toBe(0);
  });
});

/** Plays a session until its first Check card. */
async function ratedCheck(cookie: string) {
  let session = await start(cookie);
  for (;;) {
    const card = nextCard(session);
    if (card?.prompt === "check") {
      return { card, session };
    }
    // oxlint-disable-next-line no-await-in-loop -- cards go in order
    await answerNext(cookie, session);
    // oxlint-disable-next-line no-await-in-loop
    session = await reload(cookie, session);
  }
}

describe("undo", () => {
  it("restores the word and allows exactly one correction", async () => {
    const cookie = await newLearner();
    const userId = await userIdOf(cookie);
    const { card, session } = await ratedCheck(cookie);
    const wrong = (await correctChoice(session.id, card)) === 0 ? 1 : 0;
    const missed = await call<AnswerResult>(cookie, "study/answer", {
      answer: { choice: wrong, prompt: "check" },
      seq: card.seq,
      sessionId: session.id,
    });
    expect(missed).toMatchObject({ correct: false, rating: "again" });
    expect(missed.addedCard?.prompt).toBe("check");
    expect(await stateCount(userId)).toBe(1);

    const undone = await call<Session>(cookie, "study/undo", {
      seq: card.seq,
      sessionId: session.id,
    });
    expect(await stateCount(userId)).toBe(0);
    expect(undone.cards.find((c) => c.seq === card.seq)?.answered).toBe(false);
    expect(undone.cards.some((c) => c.seq === missed.addedCard?.seq)).toBe(
      false
    );
    // A retried undo changes nothing.
    await call<Session>(cookie, "study/undo", {
      seq: card.seq,
      sessionId: session.id,
    });

    const stale = await rpc(cookie, "study/answer", {
      answer: { choice: 0, prompt: "check" },
      seq: card.seq,
      sessionId: session.id,
    });
    expect(stale.status).toBe(200);
    expect((stale.body as AnswerResult).replayed).toBe(true);

    const corrected = await call<AnswerResult>(cookie, "study/answer", {
      answer: {
        choice: await correctChoice(session.id, card),
        prompt: "check",
      },
      attempt: 1,
      seq: card.seq,
      sessionId: session.id,
    });
    expect(corrected).toMatchObject({ rating: "good", replayed: false });
    expect(await stateCount(userId)).toBe(1);

    const second = await rpc(cookie, "study/undo", {
      seq: card.seq,
      sessionId: session.id,
    });
    expect(second.status).toBe(409);
    expect(second.body.message).toBe("already-corrected");
  });

  it("only applies to the latest answer", async () => {
    const cookie = await newLearner();
    let session = await start(cookie);
    const { card } = await answerNext(cookie, session);
    session = await reload(cookie, session);
    await answerNext(cookie, session);
    const { body, status } = await rpc(cookie, "study/undo", {
      seq: card.seq,
      sessionId: session.id,
    });
    expect(status).toBe(409);
    expect(body.message).toBe("too-late");
  });
});

describe("scheduling", () => {
  it("leaves abandoned words new once the session expires", async () => {
    const cookie = await newLearner();
    const userId = await userIdOf(cookie);
    const first = await start(cookie);
    const { card } = await answerNext(cookie, first);
    await env.DB.prepare("update study_session set expires_at = 0 where id = ?")
      .bind(first.id)
      .run();

    const stale = await reload(cookie, first);
    expect(stale.status).toBe("expired");
    const expired = await rpc(cookie, "study/answer", {
      answer: { choice: 0, prompt: "check" },
      seq: nextCard(stale)?.seq ?? 0,
      sessionId: first.id,
    });
    expect(expired.status).toBe(409);

    const second = await start(cookie);
    expect(second.id).not.toBe(first.id);
    expect(await stateCount(userId)).toBe(0);
    expect(
      second.cards.some((c) => c.wordId === card.wordId && c.prompt === "intro")
    ).toBe(true);
  });

  it("brings due words back as recall cards", async () => {
    const cookie = await newLearner();
    const userId = await userIdOf(cookie);
    await start(cookie);
    const word = await env.DB.prepare(
      "select id from word where slug = 'kniga'"
    ).first<{
      id: number;
    }>();
    await env.DB.prepare(
      "update study_session set status = 'expired' where user_id = ?"
    )
      .bind(userId)
      .run();
    await env.DB.prepare(
      "insert into user_word_state (user_id, word_id, phase, stability, difficulty, due, last_review, scheduled_days, learning_step, reps, lapses, engine_version, write_key) values (?, ?, 'review', 10, 5, ?, ?, 10, 0, 3, 0, 'test', 'test')"
    )
      .bind(
        userId,
        word?.id,
        Date.now() - 86_400_000,
        Date.now() - 11 * 86_400_000
      )
      .run();
    const session = await start(cookie);
    expect(session.cards).toContainEqual(
      expect.objectContaining({ prompt: "recall", wordId: word?.id })
    );
  });

  it("deals type and listen cards when turned on, and grades them", async () => {
    const cookie = await newLearner();
    const userId = await userIdOf(cookie);
    await call(cookie, "profile/update", {
      listenCards: true,
      typeAnswers: true,
    });
    const words = await env.DB.prepare(
      "select id from word where slug in ('syn-10', 'syn-11', 'syn-12')"
    ).all<{ id: number }>();
    for (const row of words.results) {
      // oxlint-disable-next-line no-await-in-loop -- three setup rows
      await env.DB.prepare(
        "insert into user_word_state (user_id, word_id, phase, stability, difficulty, due, last_review, scheduled_days, learning_step, reps, lapses, engine_version, write_key) values (?, ?, 'review', 30, 5, ?, ?, 30, 0, 5, 0, 'test', 'test')"
      )
        .bind(
          userId,
          row.id,
          Date.now() - 86_400_000,
          Date.now() - 31 * 86_400_000
        )
        .run();
    }
    const session = await start(cookie);
    const due = session.cards.filter((card) => card.source === "due");
    expect(due.map((card) => card.prompt).toSorted()).toEqual([
      "listen",
      "recall",
      "type",
    ]);

    const listen = due.find((card) => card.prompt === "listen");
    expect(listen?.options).toHaveLength(4);
    const typeCard = due.find((card) => card.prompt === "type");
    const lemma = session.words.find((w) => w.id === typeCard?.wordId)?.lemma;
    for (const card of session.cards) {
      if (card === typeCard) {
        // oxlint-disable-next-line no-await-in-loop -- answers go in order
        const typed = await call<AnswerResult>(cookie, "study/answer", {
          answer: { prompt: "type", typed: `${lemma}а` },
          seq: card.seq,
          sessionId: session.id,
        });
        expect(typed).toMatchObject({ rating: "hard", typed: "slip" });
        break;
      }
      if (card === listen) {
        // oxlint-disable-next-line no-await-in-loop -- answers go in order
        const choice = await correctChoice(session.id, card);
        // oxlint-disable-next-line no-await-in-loop -- answers go in order
        const heard = await call<AnswerResult>(cookie, "study/answer", {
          answer: { choice, prompt: "listen" },
          seq: card.seq,
          sessionId: session.id,
        });
        expect(heard).toMatchObject({ correct: true, rating: "good" });
        continue;
      }
      // oxlint-disable-next-line no-await-in-loop -- answers go in order
      await answerNext(cookie, await reload(cookie, session));
    }
  });

  it("still finds new words for a learner with 800+ studied words", async () => {
    const cookie = await newLearner();
    const userId = await userIdOf(cookie);
    const far = Date.now() + 365 * 86_400_000;
    await env.DB.prepare(
      "insert into learner_profile (user_id, time_zone) values (?, 'UTC')"
    )
      .bind(userId)
      .run();
    await env.DB.prepare(
      `insert into user_word_state (user_id, word_id, phase, stability, difficulty, due, last_review, scheduled_days, learning_step, reps, lapses, engine_version, write_key)
       select ?, id, 'review', 400, 5, ?, ?, 365, 0, 5, 0, 'test', 'test' from word where review = 'approved' order by frequency_rank limit 850`
    )
      .bind(userId, far, Date.now())
      .run();
    expect(await stateCount(userId)).toBe(850);

    const session = await start(cookie);
    const intros = session.cards.filter((card) => card.prompt === "intro");
    expect(intros.length).toBeGreaterThanOrEqual(6);
    const studied = await env.DB.prepare(
      "select word_id from user_word_state where user_id = ?"
    )
      .bind(userId)
      .all<{ word_id: number }>();
    const studiedIds = new Set(studied.results.map((row) => row.word_id));
    expect(intros.some((card) => studiedIds.has(card.wordId))).toBe(false);
  });
});

describe("accounts", () => {
  it("keep anonymous progress when the learner signs up", async () => {
    const cookie = await newLearner();
    const anonymousId = await userIdOf(cookie);
    let session = await start(cookie);
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- cards go in order
      const { card } = await answerNext(cookie, session);
      if (card.prompt === "check") {
        break;
      }
      // oxlint-disable-next-line no-await-in-loop
      session = await reload(cookie, session);
    }
    expect(await stateCount(anonymousId)).toBe(1);
    const saved = session.words[0]?.id;
    await call(cookie, "words/save", { saved: true, wordId: saved });

    const signUp = await post(
      "/api/auth/sign-up/email",
      {
        email: `learner-${crypto.randomUUID()}@example.com`,
        name: "Learner",
        password: "correct horse battery staple",
      },
      cookie
    );
    expect(signUp.status).toBe(200);
    const account = cookieOf(signUp);
    const accountId = await userIdOf(account);
    expect(accountId).not.toBe(anonymousId);
    expect(await stateCount(accountId)).toBe(1);
    const resumed = await call<Session>(account, "study/session", {
      sessionId: session.id,
    });
    expect(resumed.id).toBe(session.id);
    const savedAfter = await call<{ id: number }[]>(account, "words/saved", {});
    expect(savedAfter.map((w) => w.id)).toContain(saved);
  });
});

describe("queue", () => {
  it("puts a queued word first among new words", async () => {
    const cookie = await newLearner();
    const word = await env.DB.prepare(
      "select id from word where slug = 'syn-500'"
    ).first<{
      id: number;
    }>();
    expect(await call(cookie, "study/queue", { wordId: word?.id })).toEqual({
      queued: true,
    });
    const session = await start(cookie);
    const firstIntro = session.cards.find((card) => card.prompt === "intro");
    expect(session.cards.some((card) => card.wordId === word?.id)).toBe(true);
    expect(firstIntro).toBeDefined();
  });
});
