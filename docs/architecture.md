# Architecture and recipes

How the pieces of Rooted Russian fit together, and the code pattern for each common kind of change. [`AGENTS.md`](../AGENTS.md) has the rules and the order of work; this file has the detail. File paths are from the repo root.

## The shape

```
 web (TanStack Start, browser)  ─┐                      ┌─ packages/api procedures ─ D1 (Drizzle)
                                 ├─ HTTPS ─ server Worker (Hono)
 native (Expo Go)               ─┘                      └─ Better Auth (/api/auth/*)
```

- Both apps call one API: oRPC procedures on the server Worker at `/rpc`, through the client in `packages/client/src/api.ts`.
- Everything is on Cloudflare: two Workers, D1, R2 (audio, backups, seed snapshots), Workflows, Email Sending and rate limits. `packages/infra/alchemy.run.ts` declares all of it, per stage.
- Stages:

| Stage | Web | API |
| --- | --- | --- |
| `dev` | `dev.rootedrussian.com` | `dev-api.rootedrussian.com` |
| `prod` | `rootedrussian.com` | `api.rootedrussian.com` |

## A request, end to end

The server's middleware runs in this order (`apps/server/src/index.ts`):
1. Logging and security headers.
2. CORS, from the `CORS_ORIGIN` allow-list.
3. The Origin check: a POST to `/rpc/*` or `/api-reference/*` from a browser origin outside the list gets 403. The native app sends no Origin. A new POST route outside those paths isn't covered, so add it to the check's list.
4. Fixed routes:
   - `/api/auth/*`: Better Auth, behind a coarse per-IP limit.
   - `/api/billing/revenuecat`: the RevenueCat webhook.
   - `/audio/*`: word audio clips from R2.
   - `/email/unsubscribe`: the reminder emails' unsubscribe link.

   These three answer without a session, so each sits behind the API limit per IP.
5. For everything else, `createContext` (`apps/server/src/context.ts`) reads the session and builds the `Context`.
6. The per-learner API limit, and a tighter limit on paid AI runs. That limit matches admin AI and audio procedures by path (`PAID_RUN`): name a new one that starts a paid run `…/start` or `…/replay`, or extend the pattern.
7. oRPC.

`Context` (`packages/api/src/context.ts`) holds:
- `session`: may be the cookie cache's copy.
- `db`
- `premiumEnforced`
- `ai`, `billing` and `analytics`: each is null on a stage without its keys.
- `audio`: always there, but its `voice` is null without a TTS provider.

Packages never read env. The server reads it (`ENV` from `apps/server/src/env.server.ts`) and passes values and services in through `Context`.

The procedure builders are in `packages/api/src/index.ts`:

| Builder | For | Session check |
| --- | --- | --- |
| `publicProcedure` | Health check, public pages | None |
| `readProcedure` | Reads. They may settle state the next read would settle anyway, such as marking a round past its day expired, but never record anything from the caller | Runs alongside the handler and withholds the answer if the session has ended. Adds no wait |
| `protectedProcedure` | Anything that writes. The default | Before the handler runs. About one query |
| `entitledReadProcedure` | Premium reads | As `readProcedure`, then `requirePremium` |
| `adminProcedure` | `/admin` | One joined query for the session, role, ban and two-factor. 401 or 403 |

Routers are plain objects of procedures. `packages/api/src/routers/index.ts` assembles them into `appRouter`, and its type is what the clients infer from. A procedure's error is an `ORPCError` with a code (`NOT_FOUND`, `FORBIDDEN`, `PREMIUM_REQUIRED` with status 402, and so on). Clients branch on those codes with the helpers in `packages/client/src/online.ts` and `billing/gate.ts`.

On the client:
- **Web** (`apps/web/src/utils/orpc.ts`): fetches with `credentials: "include"`. A failed query shows a toast unless it's a Premium refusal or the browser is offline.
- **Native** (`apps/native/utils/orpc.ts`): uses `expo/fetch` and sends the session cookie from the Expo auth client's SecureStore. It wires React Query's online and focus managers to the phone, and keeps the renewed session cache cookie (`keepSessionCache`).

## Sessions and sign-in

- **Lifetime:** sessions last a year and renew daily while in use. A learner ends one from Settings, Devices.
- **Cookie cache:** a signed cookie holds a copy of the session for five minutes, so calls skip the session lookup. Every signed-in procedure still checks the session row (table above), so an ended session is refused on its next call.
  - The 401 also drops the cache cookie, and the apps then sign out.
  - Anything that can change mid-session (role, ban, two-factor) must be read from the database, never from `context.session.user`.
- **Two-factor (TOTP):** admin needs it.
  - `adminProcedure`, and a guard on Better Auth's own `/admin/*` endpoints, refuse an admin without it.
  - Web `/admin` walks an admin through turning it on (`apps/web/src/components/admin/two-factor-setup.tsx`).
  - Sign-in on both apps asks for the code when Better Auth answers `twoFactorRedirect`.
- **Passwords:** sign-up, reset and change refuse one known from a breach (`packages/auth/src/breached-password.ts`, fail-open).
- **Rate limits:** sign-in, sign-up and reset have exact per-IP limits, counted in the D1 table `auth_rate_limit`. Reset and verification emails are also limited per address (`EMAIL_LIMITS` in `packages/auth/src/guards.ts`), so no one can flood an inbox from many IPs.

## Data

The schema is in `packages/db/src/schema/`:

| File | Holds |
| --- | --- |
| `auth.ts` | Better Auth's tables (user, session, account, verification, two_factor) and Stripe subscriptions |
| `content.ts` | Words, senses, forms, roots, relations, sentences, search terms, collections, tags, audio refs, sources |
| `study.ts` | Per-learner state: profile, word states, sessions and their cards, review and practice logs, queue, saved, paused, reports |
| `ai.ts` | AI runs, `word_enrichment` (one current row per word) and `word_flag` |
| `billing.ts` | The `entitlement` table both payment providers write to |
| `rate-limit.ts` | `auth_rate_limit` |

Content rules:
- The seed writes content rows with a `review` state (pending, approved or rejected).
- An admin edit sets `edited_at`, and the seed never overwrites such a row.
- AI output lives in its own tables, so a re-seed keeps it.
- Learner queries always filter on `review = 'approved'`.

Learner data:
- Every learner table cascades from `user.id` with `onDelete: "cascade"`, directly or through a parent (`study_session_card` through `study_session`). Deleting an account deletes it all.
- Two lists name the learner tables. Add a new table to both:
  - the weekly R2 backup (`TABLES` in `apps/server/src/backup.ts`)
  - "Download my data" (`exportLearnerData` in `packages/api/src/account.ts`)
- They differ on purpose:
  - The backup copies whole rows, `account`'s password hash included, so a restore can sign people in. A new table with a column that shouldn't leave the database needs a column filter there.
  - The export picks its columns and leaves secrets out.
- Backups are kept for eight weeks, and deleting an account doesn't remove it from them.

## Study

- **The engine** (`packages/study-engine`) is pure. It maps answers to FSRS ratings, schedules, builds sessions, estimates the level, derives stages, and fits FSRS weights to a learner's own reviews. Its README lists the guarantees.
- **The procedures** (`packages/api/src/routers/study.ts`, logic in `packages/api/src/study/`):
  - `start`, `session`, `answer`, `undo`: a round, created and resumed by a client-made session id.
  - `pause`, `queue`: take a word out of rounds, or put it first.
  - `today`: the Today view.
  - `pack`, `sync`: offline study.
- **On the client** (`packages/client/src/study/`):
  - Answers are graded locally and shown at once.
  - The save runs in the background, at most one ahead, and Continue waits for it.
  - An outbox retries failed saves.
- **Offline:** `study.pack` downloads due words and new candidates. Rounds played offline are queued and sent with `study.sync`.
- **Tests:** `pnpm test:lifecycle` lives learners through 90 days on a simulated clock, against the real procedures.

## Premium

- Free covers reviews and new words. Premium adds the practice games, every Explore set, and Type and Listen cards (product spec §8).
- One server-side `entitlement` table, written by two providers:
  - Stripe through Better Auth's plugin on web (`packages/auth/src/stripe.ts`).
  - RevenueCat's webhook on native (`packages/api/src/billing/revenuecat.ts`).
- Gating is enforced only when `PREMIUM_ENFORCED=true`. Until then everything is open.

## Background work

- **The hourly cron** (`apps/server/src/cron.ts`) runs these jobs one after another. A failing job doesn't stop the rest.

| Job | What it does |
| --- | --- |
| `backup` | Sundays: learners' data to R2 |
| `prune` | Daily: expired sessions, tokens and rate-limit windows |
| `remind` | Opted-in learners' daily email, at their local hour |
| `tune` | Weekly: refits each learner's FSRS weights, a few learners per run |

- **Workflows:** `EnrichWorkflow` (AI text) and `AudioWorkflow` (word audio) are durable, batched and resumable. They're declared in `alchemy.run.ts` and their classes are exported from `apps/server/src/index.ts`. Only an admin starts them, from `/admin/ai`, after seeing an estimate.

## Recipes

The example feature throughout is "notes": a learner writes a note on a word.

### A table

In `packages/db/src/schema/study.ts`, reusing the file's column helpers:

```ts
/** A learner's own note on a word. */
export const wordNote = sqliteTable(
  "word_note",
  {
    createdAt: createdAt(),
    text: text("text").notNull(),
    userId: userId(),
    wordId: wordId(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.wordId] })]
);
```

Then:
1. Export it from `packages/db/src/schema/index.ts`.
2. Generate the migration. In `packages/db`, run `pnpm exec drizzle-kit generate --name word_notes`, and commit the new `src/migrations/<timestamp>_word_notes/` folder.
3. Add the table to the backup list and the data export (see [Data](#data)).

Columns are snake_case in SQL and camelCase in TypeScript, with keys sorted (the linter sorts object keys).

### A procedure

In the router that owns the area. Put the logic in a domain file once it's more than a query or two:

```ts
// packages/api/src/routers/words.ts, inside wordsRouter
/** The learner's note on a word, or null. */
note: readProcedure
  .input(z.object({ wordId: z.number().int().min(1) }))
  .handler(({ context, input }) =>
    getNote(context.db, context.session.user.id, input.wordId)
  ),
/** Saves the learner's note on a word; empty text deletes it. */
setNote: protectedProcedure
  .input(z.object({ text: z.string().max(500), wordId: z.number().int().min(1) }))
  .handler(({ context, input }) =>
    setNote(context.db, context.session.user.id, input, new Date())
  ),
```

- Pass `new Date()` in from the handler rather than calling it deep inside, so tests can control time.
- A new router file exports a plain object (`export const notesRouter = { … }`), added to `appRouter` in `routers/index.ts`.
- Throw `new ORPCError("NOT_FOUND")` and the like for expected failures. The server logs only 5xx.

### A server test

Server tests sign real learners up and call the Worker in-process (`apps/server/test/admin.test.ts` has fuller helpers):

```ts
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

import { signUp } from "./accounts";

async function rpc(cookie: string, path: string, json: unknown = {}) {
  const response = await exports.default.fetch(`http://localhost:3000/rpc/${path}`, {
    body: JSON.stringify({ json }),
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: "http://localhost:3001",
    },
    method: "POST",
  });
  const body = (await response.json()) as { json: unknown };
  return { body: body.json, status: response.status };
}

it("keeps a learner's note", async () => {
  const signedUp = await signUp();
  const cookie = signedUp.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const saved = await rpc(cookie, "words/setNote", { text: "Like выход", wordId: 1 });
  expect(saved.status).toBe(200);
});
```

- Each `signUp()` comes from its own IP, so the suite stays under the sign-up limit.
- `test/breach-list.ts` stands in for Have I Been Pwned. The one breached password is `LEAKED_PASSWORD`, from `test/accounts.ts`.
- Content: tests that need words load the fixture seed (`buildSeedSql(fixtureContent(), …)`, as in `admin.test.ts`).
- Admins: set `role = 'admin', two_factor_enabled = 1` on the user row.
- Time: domain functions take `now`, so a test can choose the day. The lifecycle tests drive a simulated clock this way.

### A web page

A signed-in page goes under `apps/web/src/routes/_auth/`. The `_auth` layout redirects to sign-in, and the route tree regenerates on build or dev:

```tsx
// apps/web/src/routes/_auth/notes.tsx
export const Route = createFileRoute("/_auth/notes")({
  component: Notes,
});

function Notes() {
  const notes = useQuery(orpc.words.notes.queryOptions());
  return (
    <AppShell>
      <PageHeader back title="Notes" />
      {notes.isError ? <LoadNotice query={notes} /> : null}
      {/* … */}
    </AppShell>
  );
}
```

- **Writes:** `useMutation(orpc.words.setNote.mutationOptions({ onSuccess }))`, then invalidate the affected queries.
- **Toasts:** `sonner`.
- **Components:** reuse `packages/ui` and `apps/web/src/components` (`ListGroup`, `ToggleRow`, `OptionGroup`, `WordList`).
- **The main nav** is the `NAV` list in `apps/web/src/components/app-shell.tsx`.

### A native screen

A file under `apps/native/app/`, registered inside the signed-in `Stack.Protected` in `app/_layout.tsx`:

```tsx
// apps/native/app/notes.tsx
export default function NotesScreen() {
  const notes = useQuery(orpc.words.notes.queryOptions());
  return (
    <Screen back title="Notes">
      {notes.isError ? <LoadNotice query={notes} /> : null}
      {/* … */}
    </Screen>
  );
}
```

```tsx
// apps/native/app/_layout.tsx, inside <Stack.Protected guard={signedIn} …>
<Stack.Screen name="notes" options={{ headerShown: false }} />
```

- **Frame:** `Screen` (`components/ui/screen.tsx`) gives the large title, back button and keyboard handling.
- **Building blocks:** `BigButton`, `IconButton`, `ListGroup` and `ListRow`, `Segmented` (`components/ui/`).
- **Toasts:** HeroUI's `useToast().toast.show({ label, variant })`.
- **Tabs** are `app/(tabs)/` and their `_layout.tsx`.
- **Styling:** Uniwind classes, with the theme colours from `apps/native/global.css`.
- **Haptics:** `lib/haptics.ts`.
- **Libraries:** only ones Expo Go ships (AGENTS.md, Rules).

### Logic both apps share

- Anything both apps would compute goes in `packages/client`, with a test beside it: derived state, copy, formatting, gating, round logic.
- Both apps import it by path, e.g. `@rooted-ru/client/words/enrichment`.
- Hooks there take what differs per platform as arguments (the API client, storage), as `study/use-study-session.ts` does.

### Premium

- **Reads:** use `entitledReadProcedure`.
- **Writes, or a procedure that's only partly Premium:** call `requirePremium(context, userId, now)`, or `hasExtras(…)` for a yes or no (`packages/api/src/billing/entitlement.ts`).
- **On the client:** `isPremiumRequired(query.error)` decides whether to show the paywall in place. Retry nothing it refused.
- **Analytics:** paywall opens are tracked with a `PaywallSource`; add a source in `packages/analytics` when the paywall opens from somewhere new.

### An admin page

1. Add procedures to `packages/api/src/routers/admin.ts` with `adminProcedure`, logic in `packages/api/src/admin/`.
2. Add a page under `apps/web/src/routes/_auth/admin/`, wrapped in `AdminShell` (`apps/web/src/components/admin/admin-shell.tsx`), plus an entry in its `NAV` list.

Admin is web only.

### An analytics event

1. Add it to `AnalyticsEvents` in `packages/analytics/src/index.ts` with its property types. Use counts and choices, never word text or learner input.
2. Send it from both apps:
   - web: `analytics().track("note_saved", { … })`
   - native: `analytics.track("note_saved", { … })`

### A server env variable or binding

1. Declare it in `serverEnv` in `packages/infra/alchemy.run.ts`:
   - a setting: `Config.String("NAME").pipe(Config.withDefault(""))`
   - a secret: `...optionalSecret("NAME")`
   - or a binding: a bucket, rate limit or Workflow.
2. Add it to `packages/infra/.env.stage.example` with a comment, and document it in `docs/setup.md` §2.
3. Give it a test value in `apps/server/vitest.config.ts` (miniflare `bindings`) if tests reach it.
4. Read it as `ENV.NAME` in `apps/server`, and pass what `packages/api` needs through `Context`.

Web and native public variables are different: they go in that app's `.env.schema` (varlock generates `src/env.ts`). Web build values are set per stage in `alchemy.run.ts`, in the `env` of the `Cloudflare.Website.Vite("web", …)` resource. Web code reads them through the hand-written `apps/web/src/env.public.ts`, typed from the generated `src/env.ts`.

### A cron job

1. Add an entry to `jobs` in `apps/server/src/cron.ts`. It gets `now` and returns a summary to log.
2. Keep each run bounded: a batch size, or a check on the hour.

The CPU budget per run is small, so heavy work goes in small batches across runs, as `tune` does.

### An email

1. Write the template in `packages/auth/src/emails.ts`, returning `{ subject, text, html }` as `reminderEmail` does.
2. Send it with the server's `mailer()` (`apps/server/src/services.ts`). It's null on a stage without `MAIL_FROM`, so handle that.

Reminders go only to confirmed addresses. Do the same for any email the learner didn't just ask for.

### A public page

1. Add a route at the top of `apps/web/src/routes/` with `marketingHead` (`apps/web/src/lib/page-head.ts`).
2. Add one entry to `PUBLIC_PAGES` in `apps/web/src/lib/public-pages.ts`. It drives the prerender, `sitemap.xml` and `/llms.txt`.

Competitor facts link their official page with a checked date (plan M13).

### A practice mode

[`docs/practice-modes.md`](practice-modes.md) covers the generator in `packages/api/src/practice/`, the question kinds, and the shared round hook. Add the mode to `PRACTICE_MODES`; both apps render it from the shared hook.

## Verifying on dev

1. **Checks:** `pnpm check`, `pnpm check-types`, `pnpm test`.
2. **Deploy:** check no AI run is in progress (`scripts/qa/d1.sh "select status, count(*) from ai_run group by status"`), then `pnpm deploy:dev`. Migrations apply as part of the deploy.
3. **Web:** run the browser scripts in `scripts/qa` against dev:
   - `tour.mjs` walks sign-up, a round and every learner page at phone size, and reports console errors.
   - Feature scripts follow the same shape. Write one for a new flow and commit it.
4. **Native:**
   - Start Metro (`pnpm dev:native`, Node 24). Open it in Expo Go on the Android emulator with `PORT=<port> scripts/qa/adb.sh open`.
   - Drive it with `adb.sh tap` and `adb.sh text`, and take screenshots with `adb.sh shot`.
   - Look at the screenshot before believing `adb.sh text`, which can miss long selectable text.
5. **Data:** `scripts/qa/d1.sh "<sql>"` reads or fixes rows on dev.

## Things that have cost time

- **Turbo and drizzle-kit:** `pnpm db:generate` through turbo fails without a terminal UI. Run drizzle-kit in `packages/db` directly. A new table that drizzle-kit ignores wasn't exported from `schema/index.ts`.
- **Server type checks:** `apps/server`'s `check-types` builds `packages/api` first (`tsc -b`). Bare `tsc` there reports stale errors.
- **Metro and Expo Go:**
  - Never start Metro with `CI=1`: it turns off file watching, and Expo Go keeps a stale bundle.
  - Deleting files while Metro runs (a branch switch included) can crash it, so restart it.
  - Expo Go caches a production (`--no-dev`) bundle for good, so develop in dev mode.
  - If Expo Go shows a native module missing for a library it does ship (say `ExpoCrypto`), force-stop Expo Go and open the project again.
  - `expo-notifications` throws on import in Expo Go on Android, so it loads lazily (`apps/native/lib/reminders.ts`).
- **Native sign-up:** `apps/native/.env.local` must set `EXPO_PUBLIC_SITE_URL` to the same stage as `EXPO_PUBLIC_SERVER_URL`, or sign-up fails with "Invalid callbackURL".
- **The cookie cache:** a test that edits a user row (role, ban) and expects the next call to see it must go through a procedure that reads the database. `context.session.user` can be five minutes old.
- **Outbound fetch in server tests:** tests and the Worker share one isolate. Stub outbound calls with a plain wrapper in a setup file (see `test/breach-list.ts`), not a `vi.spyOn`. Some tests call `vi.restoreAllMocks()`, which would undo it.
