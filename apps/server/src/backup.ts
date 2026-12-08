// A weekly copy of what can't be rebuilt, in R2 (docs/setup.md, Backups).
// D1 Time Travel restores the whole database to any minute of the last 30
// days; this keeps eight weeks of learners' own data beyond that, and
// survives the database itself. Seeded content isn't copied: the seed
// rebuilds it, so only rows an editor changed are kept.

const PAGE = 1000;
const KEEP_WEEKS = 8;
const DAY_MS = 86_400_000;
const PREFIX = "d1/";

/** Tables copied, with a filter for those mostly rebuilt by the seed. */
const TABLES: readonly { name: string; where?: string }[] = [
  { name: "user" },
  { name: "account" },
  { name: "two_factor" },
  { name: "learner_profile" },
  { name: "user_word_state" },
  { name: "study_session" },
  { name: "study_session_card" },
  { name: "review_log" },
  { name: "study_queue" },
  { name: "word_pause" },
  { name: "saved_word" },
  { name: "practice_log" },
  { name: "word_report" },
  { name: "entitlement" },
  { name: "subscription" },
  { name: "ai_run" },
  { name: "word_enrichment" },
  { name: "word_flag" },
  { name: "audio" },
  { name: "collection" },
  { name: "collection_word" },
  { name: "word", where: "edited_at is not null" },
  { name: "sentence", where: "edited_at is not null" },
];

/** The parts of the R2 binding a backup uses. */
export interface BackupBucket {
  put: (key: string, value: ArrayBuffer | string) => Promise<unknown>;
  list: (options: { prefix: string; cursor?: string }) => Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
  delete: (keys: string[]) => Promise<void>;
}

/** One table as newline-delimited JSON, read a page at a time. */
async function dump(d1: D1Database, table: string, where?: string) {
  const lines: string[] = [];
  let after = 0;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- pages follow each other
    const { results } = await d1
      .prepare(
        `select rowid as _rowid, * from "${table}" where rowid > ?${where ? ` and (${where})` : ""} order by rowid limit ${PAGE}`
      )
      .bind(after)
      .all<Record<string, unknown>>();
    for (const row of results) {
      lines.push(JSON.stringify(row));
    }
    if (results.length < PAGE) {
      return lines;
    }
    after = Number(results.at(-1)?._rowid ?? after);
  }
}

const gzip = (text: string) =>
  new Response(
    new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))
  ).arrayBuffer();

/** Deletes copies older than eight weeks. */
async function dropOld(bucket: BackupBucket, now: Date) {
  const oldest = new Date(now.getTime() - KEEP_WEEKS * 7 * DAY_MS)
    .toISOString()
    .slice(0, 10);
  let cursor: string | undefined;
  do {
    // oxlint-disable-next-line no-await-in-loop -- listing pages follow each other
    const page = await bucket.list({ cursor, prefix: PREFIX });
    const stale = page.objects
      .map((object) => object.key)
      .filter((key) => key.slice(PREFIX.length, PREFIX.length + 10) < oldest);
    if (stale.length > 0) {
      // oxlint-disable-next-line no-await-in-loop
      await bucket.delete(stale);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

/** Copies each table to `d1/<date>/<table>.ndjson.gz`, then a manifest. */
export async function backup(
  d1: D1Database,
  bucket: BackupBucket,
  now: Date
): Promise<Record<string, number>> {
  const date = now.toISOString().slice(0, 10);
  const counts: Record<string, number> = {};
  for (const table of TABLES) {
    // oxlint-disable-next-line no-await-in-loop -- one table at a time keeps memory flat
    const lines = await dump(d1, table.name, table.where);
    counts[table.name] = lines.length;
    // oxlint-disable-next-line no-await-in-loop
    const body = await gzip(lines.join("\n"));
    // oxlint-disable-next-line no-await-in-loop
    await bucket.put(`${PREFIX}${date}/${table.name}.ndjson.gz`, body);
  }
  await bucket.put(
    `${PREFIX}${date}/manifest.json`,
    JSON.stringify({ at: now.toISOString(), counts }, null, 2)
  );
  await dropOld(bucket, now);
  return counts;
}
