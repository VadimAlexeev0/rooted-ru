# Rooted Russian: visual identity and design system (P0)

Drafted 10 Oct 2026 for milestone P0 in [plan.md](plan.md), alongside [product-spec.md](product-spec.md). Status: **draft; the direction in §2 needs Vadim's pick**. Everything is new; nothing comes from the old app.

---

## 1. Principles

1. **The Russian word is the hero.** Every screen gives the headword room, size and a typeface made for reading Cyrillic. Chrome stays quiet.
2. **Calm, not gamified.** No confetti on every tap, no mascots, no red badges. One celebration per session, on the end screen.
3. **Stress is always visible.** A stressed vowel carries an acute accent *and* the stress colour, so it reads at a glance and still works in greyscale.
4. **One system, two platforms.** Web (shadcn on Tailwind v4) and native (Uniwind on Tailwind v4) read the same tokens file. A colour or radius changes in one place.
5. **Accessible by default.** WCAG AA contrast for all text, dynamic type on native, full keyboard use on web, reduced-motion respected, and colour never the only signal.
6. **No Russian clichés.** No onion domes, matryoshkas, red stars or fake-Cyrillic lettering (Я for R). The identity is about language and growth, not souvenirs.

---

## 2. Direction

Three directions were drafted. The [clickable prototype](https://claude.ai/artifact/EiWTUMhEeowSJQpsmmpaBr) shows all three on the same screens, in light and dark. **A is proposed.**

| | A. Forest (proposed) | B. Night Ink | C. Clear Day |
|---|---|---|---|
| Feel | Calm and natural; a well-made dictionary, not a game | Dark-first, precise, tool-like (Linear, Raycast) | Bright, friendly, mainstream consumer |
| Background | Birch, a pale green-grey `#F2F4EF` | Ink `#0D1117` | White `#FFFFFF` |
| Primary | Forest `#1F5A42` | Birch blue `#8AB4FF` | Cobalt `#1E4FD8` |
| Accent / stress | Amber `#9A5414` | Coral `#FF8A65` | Ochre `#9A5B00` |
| Headword face | Literata (serif) | Onest (sans) | Manrope (sans) |
| UI face | Golos Text | Onest | Manrope |
| Shape | Soft corners (12 px cards), hairline borders, white cards on birch | Tight corners (8 px), 1 px borders, no shadows | Round (20 px cards), soft shadows |
| Risk | Can feel bookish if overdone | Cold for beginners; light mode is secondary | Looks like many other apps |

Why A: it fits the name (roots, growth, things that last), it avoids both the bright-cartoon look of most language apps and the cream-and-terracotta look of many new products, and a serif headword is the clearest way to show stress marks and Cyrillic letterforms to a learner. It also has a strong dark mode, below.

The rest of this document specifies **A**. If Vadim picks B or C, the token names stay the same and only values change.

---

## 3. Brand

- **Name:** Rooted Russian. Short form in UI: Rooted.
- **Wordmark:** "rooted" in Literata semibold, lowercase, with the two o's subtly joined at the baseline like a root. "russian" sits beside it in Golos Text, muted, when space allows.
- **App icon:** a forest-green square with a single cream glyph: the Cyrillic **к** (for *ко́рень*, root) whose lower stroke extends into a short root. Readable at 29 px.
- **Voice:** direct, warm, a little dry. Short sentences. No exclamation marks except on the session end screen. We say "Round done." not "Amazing job, superstar!!!"
- **Examples:** *Start* · *Show* · *Remembered* · *Forgot* · "Back to Learning. It'll come round again soon." · "You'd likely recall 412 words today."

---

## 4. Typography

| Role | Face | Size / line height (mobile) | Notes |
|---|---|---|---|
| Headword (session) | Literata 500 | 44 / 52 | Optical size on; the hero |
| Headword (detail) | Literata 500 | 36 / 44 | |
| Display numbers | Literata 600 | 40 / 44 | Recall today, session end |
| Title | Golos Text 600 | 22 / 28 | Screen titles |
| Body | Golos Text 400 | 16 / 24 | Meanings, UI text |
| Russian body | Literata 400 | 17 / 26 | Example sentences, forms tables |
| Label | Golos Text 500 | 13 / 16, +2% tracking | Part of speech, small caps style |
| Caption | Golos Text 400 | 13 / 18 | Translations, hints |

Desktop web scales the headword to 56 / 64 and body to 17 / 26.

All four faces are on Google Fonts with full Cyrillic. Native bundles them through `expo-font`; web self-hosts the subsets (Latin, Cyrillic, combining marks) as `woff2`.

**Stress marks:** the content stores stress as U+0301 after the vowel. A shared `<Stressed>` component in each client splits the word and wraps the stressed vowel in a span with `text-stress`. Literata positions U+0301 correctly over Cyrillic vowels in both weights used; this is checked in the prototype. Single-syllable words and ё carry no mark, following Russian convention.

---

## 5. Colour tokens (direction A)

Semantic names follow shadcn's convention so web components work without renaming. All text pairs below meet WCAG AA (ratios measured on the background shown).

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | `#F2F4EF` | `#121613` | App background |
| `surface` (shadcn `card`) | `#FFFFFF` | `#1A1F1B` | Cards, sheets |
| `foreground` | `#1C211D` (14.8:1) | `#ECEFE8` (15.7:1) | Primary text |
| `muted-foreground` | `#5E655B` (5.4:1) | `#9AA096` (6.8:1) | Secondary text |
| `border` | `#DDE2D7` | `#2A302B` | Hairlines |
| `primary` | `#1F5A42` (7.3:1) | `#7CC7A0` (9.2:1) | Primary buttons, *Remembered*, links |
| `primary-foreground` | `#FFFFFF` | `#0E1A14` | Text on primary |
| `stress` | `#9A5414` (5.2:1) | `#E9A453` (8.6:1) | Stressed vowel, root chip |
| `forgot` (shadcn `destructive`) | `#A8432D` (5.4:1) | `#E07A62` (6.2:1) | *Forgot*, wrong pick, errors |
| `stage-learning` | `#C9822E` | `#E9A453` | Stage dot |
| `stage-growing` | `#8FB07A` | `#9CC488` | Stage dot |
| `stage-solid` | `#3E8A63` | `#5FB287` | Stage dot |
| `stage-rooted` | `#1F5A42` | `#BFE3CD` | Stage dot |

Stage dots always appear with a label or tooltip; colour alone never carries the stage.

## 6. Space, shape, elevation, motion

- **Spacing:** Tailwind's 4 px scale. Screen gutter 16 px on phones, 24 px on tablets, content max width 720 px for study and detail on web.
- **Radius:** `sm` 6 px (chips), `md` 10 px (buttons, inputs), `lg` 12 px (cards), `xl` 20 px (sheets).
- **Elevation:** borders, not shadows. One soft shadow token (`0 1px 2px rgb(28 33 29 / 0.06), 0 4px 16px rgb(28 33 29 / 0.06)`) for the session card and sheets only.
- **Touch targets:** at least 44 × 44 pt; answer buttons are 56 pt tall.
- **Motion:** 160 ms ease-out for reveals, 220 ms for sheets. The reveal slides the meaning up 8 px and fades it in; no 3D card flips. With reduced motion, everything cross-fades.
- **Haptics (native):** light impact on answer, success notification on session end.

## 7. Components

Built once per platform on the same tokens. Web uses shadcn primitives in `packages/ui`; native builds the equivalents with Uniwind classes.

| Component | Notes |
|---|---|
| `Stressed` | Renders a word with the stressed vowel in `text-stress` and an accessible label ("ходи́ть, stress on the second syllable") |
| `Headword` | `Stressed` + transliteration + speaker button |
| `StudyCard` | The session card; front and revealed states, Intro, Check, Recall variants |
| `AnswerBar` | *Forgot* / *Remembered* pair, or *Learn it* / *I know this*, or *Show* |
| `ChoiceList` | Four options for Check, with correct and wrong states |
| `StageDot` + `StageBar` | Stage indicator and the distribution bar |
| `StreakDots` | Seven-day row; `StreakCalendar` for the 16-week heatmap |
| `RecallStat` | Big number with sparkline |
| `FormsTable` | Case or conjugation table, responsive, stress-marked |
| `RootChip` | "Same root as вы́ход" |
| `SessionProgress` | Thin top bar |
| `Toast` | Undo and retry messages |

## 8. Implementation

- **One tokens file:** `packages/ui/src/theme.css` defines the tokens as CSS variables in a Tailwind v4 `@theme` block with light and dark variants. Web imports it into its global CSS; native imports the same file through Uniwind's Metro config. The scaffold thread (M0) wires both; client milestones only use the classes.
- **Fonts:** a `packages/ui/fonts` folder holds the `woff2` (web) and `ttf` (native) files and one list of family names, so both platforms use identical names in classes (`font-headword`, `font-sans`).
- **Dark mode:** follows the system by default, overridable in settings. Web sets `data-theme` on `<html>`; native uses Uniwind's theme switching.
- **Icons:** Lucide on both platforms (`lucide-react`, `lucide-react-native`), 1.75 px stroke, 20 px default.
