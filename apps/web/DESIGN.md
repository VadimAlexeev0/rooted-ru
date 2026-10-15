# Web design notes: concept and art direction

The visual system (Forest palette, Literata + Golos Text, radii, motion timings) was agreed in [`docs/design-system.md`](../../docs/design-system.md) on 10 Oct 2026 and is not reopened here. This file adds what the system leaves open: the idea the public pages are built on, the signature moment, the motion verb, and the QA bar (the /awwwards method, scaled to a product: no loader, no WebGL, no smooth-scroll library).

## Brief

- **Subject:** Rooted Russian, a vocabulary app built on spaced repetition (FSRS) that connects new words to ones the learner already knows through their roots.
- **Audience:** English speakers starting or restarting Russian, mostly on phones.
- **Job of the public page:** get a visitor studying in under a minute (product spec §7.1), without an account.
- **Constraint:** Welcome stays one obvious action. Anything added below it serves that action.

## Concepts considered

|  | Idea | Anchor | Signature | O / F / Fe / P |
| --- | --- | --- | --- | --- |
| **A. Name and material** | Words grow from roots: the page has a ground line, the pitch sits above it and a real root family hangs below it | The app groups words by root (ход → вы́ход, ходи́ть…) and its top stage is literally _Rooted_ | The root system draws itself down from the root ход, each word settling at the end of its line with its stressed vowel in rust | 4 / 5 / 5 / 1 |
| B. Formal | The acute accent is the only ornament: one mark travels the page, stressing the word that matters in each section | Content stores stress as U+0301; learners need it | The accent drops onto each heading's key vowel as it scrolls in | 4 / 4 / 5 / 2 |
| C. Process | The forgetting curve: a line decays across the page and each review lifts it | FSRS scheduling | The curve drops and jumps back as sections pass | 3 / 4 / 4 / 4 |

**Pick A.** It is the name, the product's real mechanism and the top stage at once, and it can't be moved to another app (the swap test fails for any app without root families). From B we keep the detail: the stressed vowel is the one place the accent colour (`stress`) appears in text. From A's own logic, the 404 is a root with nothing grown from it.

## Concept card

```
Idea:        Russian words grow from roots, and here you can see them grow.
Metaphor:    soil and root systems: above ground is what you do, below ground is what stays.
Signature:   the root family of ход drawing itself down from the ground line on Welcome;
             each word ends its line with its stress mark in rust. Hover or focus a word to
             trace its line back to the root.
Emotion:     calm, unhurried certainty. A few minutes, and it holds.
Motion verb: "grow, then settle": lines extend from the root (stroke draw, ease-out),
             words settle 4 px into place and fade in, in reading order.
Screenshot:  the ground line across the viewport, ход just beneath it, seven stressed words
             hanging from fine green lines, the pitch and one button above.
```

## Art direction (inherited, with roles named)

| Role | Light | Dark | Source |
| --- | --- | --- | --- |
| ground | `#F2F4EF` | `#121613` | `background` |
| ink | `#1C211D` | `#ECEFE8` | `foreground` |
| muted | `#5E655B` | `#9AA096` | `muted-foreground` |
| line | `#DDE2D7` | `#2A302B` | `border` (the soil line and the root lines use `primary` at 35%) |
| accent | `#9A5414` | `#E9A453` | `stress`: stressed vowels and the root only |
| curtain | `#1F5A42` | `#7CC7A0` | `primary`: the one button and the root lines |

The palette is green on pale sage, not cream and terracotta: rust appears only on stressed vowels and the root, never as a decorative accent.

- **Type:** Literata for anything Russian and for display; Golos Text for UI and English body. Display: `clamp(2.5rem, 6vw, 4.5rem)`, leading 1.05, tracking -0.02em. Body 17/26.
- **Grid:** 12 columns on desktop (max 1200 px, 24 px gutters), 4 on phones (16 px gutters). The ground line is full-bleed; everything else aligns to the grid.
- **Shape:** radius `md` (10 px) for buttons, nothing else is rounded on Welcome.
- **Motion:** 900 ms line draw (ease-out, staggered 60 ms in reading order from the centre), word settle 400 ms. Hovers 200 ms. Reduced motion: everything drawn, nothing moves.

## Composition (Welcome)

```
 rooted russian                                     I have an account
 ------------------------------------------------------------------------
  A few minutes a day,                 (12-col: text in cols 1–7)
  and the words stay.
  Each word comes back just before you'd forget it, next to the words it
  grows from.
  [ Start learning ]   No account needed.
 ======================================================================== <- ground line (full bleed)
                                  ход                 (root, rust, Literata)
                  ╱       ╱      │       ╲       ╲
            вы́ход   вход   ходи́ть   перехо́д   прихо́дить ...  (words, glosses below)
 ------------------------------------------------------------------------
  How a word takes root            Learning  ·  first days, short gaps
  (depth gauge: deeper = stronger) Growing   ·  under a week between reviews
                                   Solid     ·  one week to two months
                                   Rooted    ·  more than two months
 ------------------------------------------------------------------------
  Words from Wiktionary · sentences from Tatoeba                (footer)
```

Phone (390 px): the pitch stacks over the button; the root family becomes two staggered columns under the ground line; the depth gauge keeps its vertical form.

## QA bar

Per the /awwwards method: production build, `shoot.mjs` (desktop, throttled phone, reduced motion, keyboard) and `audit.mjs`, then a fresh critic on every pass. Targets: zero console errors and serious axe violations, no overflow at 390 px, mobile LCP under 2.5 s, CLS under 0.05, every critic score at 8 or above.

## QA log

- **15 Oct 2026, pass 1** (fresh critic, evidence only): 6.7. Login opened on sign-up for "I have an account", the keyboard path stuck on a disabled submit, login was an unstyled form.
- **Pass 2**: 7.0 (Design 7, Usability 7, Creativity 7, Content 7; Accessibility 8, Responsive 8). Audit 0 FAIL; axe 0 violations; mobile LCP 0.7 to 0.9 s, CLS under 0.04; 60 fps.
- **Open, to reach 8:** carry the root figure onto sources and login (not only the copy); give the stage section's left column a drawn stem; a second worked family on Welcome; capture the page transition mid-flight on the deployed dev stage (local captures only show the end state).
- **Native (M5), 15 Oct 2026:** Welcome carries the phone taproot figure of ход under the ground line (react-native-svg, words fade in in reading order). Login keeps the stressed "ко́рень" mark. HeroUI buttons and fields take radius md (10 px) and Golos labels. The navigation theme follows Forest light and dark. Checked from an Expo web export at 390 px in both schemes. Today and Study need the deployed API (localhost is not in the CORS allow-list).
