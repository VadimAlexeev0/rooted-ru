# QA scripts

Hand-run checks against a deployed stage (dev unless a script says otherwise). They read keys from `packages/infra/.env.<stage>.local` at run time and never print them. Screenshots and logs go to `.scratch/` (git-ignored).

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
| `d1.sh "<sql>"` | One SQL statement on the dev D1. |
| `tts-probe.py` | Gemini TTS free-tier probe: one word every 21 s until the daily limit, saving the clips. Run with the dev env loaded (`set -a && . packages/infra/.env.dev.local && set +a`). |
