# QA scripts

Hand-run checks against a deployed stage: dev, unless a script says otherwise or `QA_WEB=https://rootedrussian.com` points the browser scripts at prod. They read keys from `packages/infra/.env.<stage>.local` at run time and never print them. Screenshots and logs go to `.scratch/` (git-ignored).

Browser scripts take the playwright-core directory and a Chrome binary first, for example:

```bash
node scripts/qa/round.mjs ~/.bun/install/cache/playwright-core@1.59.1@@@1 ~/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome .scratch/loop
```

| Script | What it does |
| --- | --- |
| `round.mjs <pw> <chrome> <out>` | Signs a new learner up on dev, skips onboarding and plays rounds, logging every card's text and buttons and any failed API call. |
| `signup.mjs <pw> <chrome> <out>` | Welcome → sign-up → onboarding on web. |
| `shots.mjs <pw> <chrome> <cookie jar> <out> <path>...` | Phone and desktop screenshots of signed-in pages, with console errors. |
| `checkout.mjs <pw> <chrome> <cookie jar> <out>` | Opens Stripe Checkout from the paywall and fills the test card. Stripe's bot check stops headless runs at _Start trial_. |
| `portal.mjs <pw> <chrome> <cookie jar> <out>` | Opens the Stripe billing portal from `/premium`. |
| `gating.mjs <pw> <chrome> <out>` | As a free learner with `PREMIUM_ENFORCED=true`: locked set tiles and page, Match, and the Type answers toggle lead to the paywall, with no error toasts. |
| `days.mjs [days]` | Scheduling across days: a new learner plays a round, their study moves `days` (default 2) into the past, and the next round must lead with due words. No browser. |
| `distractors.ts [sample]` | Check-option audit on dev content: the API's picker on a frequency-spread sample, with near-meaning and long-gloss patterns marked. Run with `pnpm dlx tsx@4.20.3`. |
| `common-words.mjs <pw> <chrome> <out>` | The public list of common words: all 1,000 rows in the server-rendered HTML, no overflow or console errors on phone and desktop, screenshots. |
| `adb.sh text \| tap <text> \| shot <file> \| open` | Drives the Android emulator in Expo Go for native checks: screen texts, tap by text or accessibility label, screenshot, open Metro (`PORT`, default 8081) through `adb reverse`. |
| `d1.sh "<sql>"` | One SQL statement on the dev D1. |
| `tts-probe.py` | Gemini TTS free-tier probe: one word every 21 s until the daily limit, saving the clips. Run with the dev env loaded (`set -a && . packages/infra/.env.dev.local && set +a`). |
