# QA scripts

Hand-run checks against a deployed stage: dev, unless a script says otherwise or `QA_WEB=https://rootedrussian.com` points the browser scripts at prod. They read keys from `packages/infra/.env.<stage>.local` at run time and never print them. Screenshots and logs go to `.scratch/` (git-ignored).

Browser scripts take a playwright-core directory and a Chromium binary first. To set them up once:

```bash
npm i --prefix .scratch/tools playwright-core@1.59.1 && node .scratch/tools/node_modules/playwright-core/cli.js install chromium
```

Then, for example:

```bash
node scripts/qa/round.mjs .scratch/tools/node_modules/playwright-core ~/.cache/ms-playwright/chromium-1217/chrome-linux64/chrome .scratch/loop
```

| Script | What it does |
| --- | --- |
| `round.mjs <pw> <chrome> <out>` | Signs a new learner up on dev, skips onboarding and plays rounds, logging every card's text and buttons and any failed API call. |
| `signup.mjs <pw> <chrome> <out>` | Welcome → sign-up → onboarding on web. |
| `shots.mjs <pw> <chrome> <cookie jar> <out> <path>...` | Phone and desktop screenshots of signed-in pages, with console errors. |
| `tour.mjs <pw> <chrome> <out> [desk\|phone]` | A design tour: signs a learner up, walks onboarding, the paywall and a first round, then every learner page, at 1440×900 and 390×844. |
| `practice-rounds.mjs [studied] [mode...]` | Dev only. Makes a learner with studied words and Premium in the dev D1, then prints one round of each practice mode, to check the generators against real content. |
| `practice-tour.mjs <pw> <chrome> <out> <email> [desk\|phone]` | Signs in as a learner (e.g. one from `practice-rounds.mjs`; run both with the same `QA_PASSWORD`) and plays every practice mode to its finish screen, with screenshots. |
| `contact-sheet.py <dir> [per row] [width]` | Tiles a folder of screenshots into sheets for review. Run with `uv run --no-project --with pillow python`. |
| `offline.mjs <pw> <chrome> <out>` | Offline study on web: a new learner turns on Study offline, the browser goes offline, Today reloads from the service worker and a round runs from the pack; back online it syncs, and the learner's sessions are printed from the dev D1. |
| `checkout.mjs <pw> <chrome> <cookie jar> <out>` | Opens Stripe Checkout from the paywall and fills the test card. Stripe's bot check stops headless runs at _Start trial_. |
| `portal.mjs <pw> <chrome> <cookie jar> <out>` | Opens the Stripe billing portal from `/premium`. |
| `gating.mjs <pw> <chrome> <out>` | As a free learner with `PREMIUM_ENFORCED=true`: locked set tiles and page, Match, and the Type answers toggle lead to the paywall, with no error toasts. |
| `days.mjs [days]` | Scheduling across days: a new learner plays a round, their study moves `days` (default 2) into the past, and the next round must lead with due words. No browser. |
| `distractors.ts [sample]` | Check-option audit on dev content: the API's picker on a frequency-spread sample, with near-meaning and long-gloss patterns marked. Run with `pnpm dlx tsx@4.20.3`. |
| `common-words.mjs <pw> <chrome> <out>` | The public list of common words: all 1,000 rows in the server-rendered HTML, no overflow or console errors on phone and desktop, screenshots. |
| `adb.sh text \| tap <text> \| shot <file> \| open` | Drives the Android emulator in Expo Go for native checks: screen texts, tap by text or accessibility label, screenshot, open Metro (`PORT`, default 8081) through `adb reverse`. |
| `native-signin.sh <email> <password>` | From native Today: signs out and back in, then prints the screen, to check that signing in lands on Today. Start Metro without `CI=1`, which turns off its file watching and leaves Expo Go on a stale bundle. |
| `d1.sh "<sql>"` | One SQL statement on a stage's D1 (dev, or `STAGE=prod`). Before every deploy: `d1.sh "select status, count(*) from ai_run group by status"`, and don't deploy while a run is going. |
| `answer-latency.mjs` | Times the study API as a round uses it: a throwaway learner's first round, ten answers, with network and session-lookup baselines. `QA_API` picks the stage. No browser. |
| `native-onboarding.sh [shots dir]` | Walks native onboarding in Expo Go on the emulator from Welcome to the first round with a throwaway account, a screenshot per step. Start signed out. |
| `d1-move-export.sh <stage> [database]` | Exports a stage's database for a move to another location (`MOVING` in `alchemy.run.ts`): a full backup, and the rows ordered parents first for the next deploy to import. |
| `two-factor.mjs <pw> <chrome> <out>` | Dev only. Makes a new account an admin, turns on two-factor sign-in at `/admin`, then signs in again with a code. Saves the account and its key to `<out>/account.json` for native checks. |
| `totp.mjs <key or otpauth URI>` | Prints the current authenticator code for a two-factor key. |
| `tts-probe.py` | Gemini TTS free-tier probe: one word every 21 s until the daily limit, saving the clips. Run with the dev env loaded (`set -a && . packages/infra/.env.dev.local && set +a`). |
