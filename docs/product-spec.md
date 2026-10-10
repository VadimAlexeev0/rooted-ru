# Rooted Russian: product spec (P0)

Drafted 10 Oct 2026 for milestone P0 in [plan.md](plan.md). Status: **draft, waiting on Vadim's decisions in §9**. Visual identity and tokens are in [design-system.md](design-system.md).

Everything here is designed fresh. Nothing is carried over from the old app.

Items marked **Default** are choices made so the work can move. Vadim can overturn any of them; the ones that change the product most are listed in §9.

---

## 1. Who it's for and what it promises

**Learner at launch (Default):** an English-speaking adult who can sound out Cyrillic, or is willing to learn it in the first week, and wants to build Russian vocabulary in a few minutes a day.

**Promise:** *A few minutes a day, and the words stay.* The app decides what to study, sessions are short and end cleanly, and progress is shown honestly from the memory model.

**What we deliberately don't do**
- No mascots, hearts, lives or leagues. Motivation comes from visible progress and a streak, not pressure.
- No grammar course. Grammar appears only where a word needs it (forms, aspect, gender).
- No sentence translation exercises in MVP. The unit of learning is a word.

**Interface language:** English only at launch (Default). Russian is always shown with stress marks.

---

## 2. Core concepts

| Concept | What the learner sees | What it is underneath |
|---|---|---|
| **Word** | A headword with stress, meanings, audio, forms and examples | A lexeme plus its senses (M1) |
| **Session** | "Today's round": about 20 cards, ~5 minutes, with an end screen | `study_session` built by `buildSession` |
| **Card** | One prompt about one word | `study_session_card` (keyed by card instance, never word id) |
| **Answer** | Remembered / Forgot (plus checks and typing, §4) | One `review_log` row and one FSRS rating |
| **Stage** | New, Learning, Growing, Solid, Rooted | Derived from FSRS state for display only (§5) |
| **Recall today** | "You'd likely recall 412 words today" | Sum of FSRS retrievability over the learner's words |
| **Root family** | Words sharing a root, e.g. *ход*: ходи́ть, вы́ход, перехо́д | Word relation data from M1 (§6.4) |
| **Saved** | Words bookmarked for later | Per-user list; saving does not schedule a word |

The name *Rooted* does double duty: words become **rooted** in memory (the top stage), and Russian vocabulary is built from **roots**, which the app uses to connect new words to known ones.

---

## 3. Navigation and screen map

### Structure

| Native (tab bar) | Web, desktop (left rail) | Web, mobile width |
|---|---|---|
| **Today** | Today | Bottom bar, same as native |
| **Words** (search, saved, explore) | Words | |
| **Progress** | Progress | |
| Profile via avatar, top right of Today | Profile and settings at the bottom of the rail | |

A study session is full screen on every platform: no tab bar, no rail, one close button.

### Screens

| Screen | Phase | Section |
|---|---|---|
| Welcome and onboarding | MVP | §7.1 |
| Today | MVP | §7.2 |
| Study session | MVP | §4, §7.3 |
| Session end | MVP | §7.4 |
| Word detail | MVP | §7.5 |
| Words: search and saved | MVP | §7.6 |
| Words: explore sets | v1 | §7.6 |
| Progress | MVP | §7.7 |
| Profile and settings | MVP (basic), v1 (full) | §7.8 |
| Save your progress (account upgrade) | MVP | §7.9 |
| Sign in | MVP | §7.9 |
| Paywall | v1 | §8 |
| Practice | v1 | §7.10 |
| Admin | v1, web only | §7.11 |

---

## 4. Answering on top of FSRS

### 4.1 Principles

1. **Self-grading is two buttons.** *Forgot* and *Remembered*. Four-button grading (Again / Hard / Good / Easy) is where learners are least consistent, and FSRS schedules well on pass/fail alone.
2. **Objective checks where self-grading is weakest.** The first test of a new word is a multiple-choice check, so the first rating is a fact, not a guess.
3. **Only study answers schedule.** Practice modes never touch FSRS (plan §5).
4. **A word has no state until it is answered.** An introduction card alone does not create state.
5. **No hidden inference.** We don't turn reveal time into Hard or Easy. Time is logged for analysis and for re-fitting FSRS later, not for grading.

### 4.2 Card types

| Card | When | Front | Learner action | Phase |
|---|---|---|---|---|
| **Intro** | First time a word appears | Headword, stress, audio, part of speech, meaning, one example, root chip | *Learn it* or *I know this* | MVP |
| **Check** | A few cards after an intro, and for words in the Learning stage | Headword + audio; pick the meaning from 4 options | Tap an option | MVP |
| **Recall** | Review of any word past Learning | Headword + audio | Tap *Show*, then *Forgot* or *Remembered* | MVP |
| **Type** | Optional setting "Type answers", for words at Growing or above | English meaning; type the Russian | Type, submit | v1 |
| **Listen** | Optional, for words at Solid or above | Audio only; pick the word or meaning | Tap an option | v1 |

**Check distractors** have the same part of speech and a similar frequency, and are never lookalikes of the target (similar spelling or a shared root), so a correct pick means the learner knows the word rather than spotted a pattern.

### 4.3 Mapping to FSRS ratings

| Learner action | FSRS rating | Notes |
|---|---|---|
| Intro → *Learn it* | none | Word stays stateless; a Check is queued a few cards later |
| Intro → *I know this* → Check correct | **Easy** | Prior knowledge: FSRS gives a high initial stability, so the word won't come back for weeks |
| Intro → *I know this* → Check wrong | none | "No problem, let's learn it." Shown as an Intro again; Check queued |
| Check correct | **Good** | |
| Check wrong | **Again** | Correct answer shown; the word comes back a few cards later as another Check |
| Recall → *Remembered* | **Good** | |
| Recall → *Forgot* | **Again** | Meaning stays on screen; the word comes back a few cards later as a Check |
| Type: exact (ignoring stress and ё/е) | **Good** | v1 |
| Type: one-letter slip, or right word in the wrong form | **Hard** | v1. We show the difference |
| Type: wrong | **Again** | v1 |
| Listen correct / wrong | **Good** / **Again** | v1 |

Hard comes only from typing, and Easy only from the prior-knowledge check. Both are objective.

**In-session repeats** use `reviewWord`'s `repeatInSession: { afterCards }`, defaulting to 3–5 cards later. Each repeat is a new card instance, so its reveal state starts fresh.

### 4.4 Undo

After any answer, an *Undo* control is available until the next answer or 5 seconds, whichever comes later. Undo sends a correction for the same `(session_id, position)` and the server restores the `before` state stored in `review_log`. This is an M3 requirement: the idempotency key must allow exactly one correction, not a second answer.

### 4.5 Keyboard and gestures

| | Web keyboard | Native |
|---|---|---|
| Show | Space | Tap the card or *Show* |
| Forgot | 1 or ← | *Forgot* button or swipe left |
| Remembered | 2 or → | *Remembered* button or swipe right |
| Check options | 1–4 | Tap |
| Play audio | A | Tap the speaker |
| Undo | Z | *Undo* in the toast |

Swipes are optional and always mirrored by buttons. Native gives a light haptic on each answer.

### 4.6 Audio

Audio plays automatically on Intro and on reveal (Default, can be turned off). The speaker button replays it; a long press (native) or Shift+A (web) plays it slowly. When a word has no audio, the speaker is hidden rather than disabled.

---

## 5. Stages and progress

### 5.1 Stages (display only)

| Stage | Rule (from FSRS state) | Meaning to the learner |
|---|---|---|
| **New** | No state yet | Not studied |
| **Learning** | FSRS state Learning or Relearning | Just met, or just forgotten |
| **Growing** | Review state, stability < 7 days | Starting to stick |
| **Solid** | Stability 7–60 days | You'll keep this with occasional reviews |
| **Rooted** | Stability > 60 days | Long-term memory |

Thresholds live in the engine config, so they are versioned with it. Stages can go down after a lapse; the UI shows that plainly ("Back to Learning") without alarm.

### 5.2 Headline numbers

- **Recall today:** the sum of predicted recall over every word the learner has studied, rounded. It rises with good reviews and drifts down when they stay away, which is the honest picture.
- **Streak:** consecutive days, in the learner's own time zone, with at least one finished session. One missed day is forgiven automatically once a week (Default), so a single bad day doesn't erase months.
- **Daily goal:** 1 session by default; options are 1, 2 or 3 sessions.

### 5.3 Level estimate

The learner never takes a placement test. The level estimate comes from Intro answers (*I know this* + Check) and early Checks, weighted by word frequency. It is shown as "You know roughly the top 1,500 words" rather than as a CEFR grade, because frequency bands are what we can actually measure. It decides which new words to introduce: mostly just beyond what the learner already knows. Resettable in settings.

---

## 6. Sessions

### 6.1 Composition

`buildSession` fills a session in this order:
1. Words due for review, lowest predicted recall first.
2. Learning-stage words due for a Check.
3. New words near the learner's level, up to the new-word cap.

**New-word cap (Default):** 6 per session, scaling down to 2 when recent recall falls below 80%, and up to 10 when it is above 92%. The Today screen shows the mix before starting ("12 reviews · 6 new · about 5 min").

If nothing is due, the session is all new words. If the learner hit the free new-word limit (§8), it is reviews only, and when there's nothing to review the Today screen says so and offers Practice or Explore instead of an empty session.

### 6.2 Length

Session length setting: **Short** (10 cards), **Standard** (20, Default), **Long** (40). In-session repeats can add up to 25% on top, so a session never grows without limit.

### 6.3 Ending, leaving and resuming

- A session ends when its last card is answered. The end screen is the only place we celebrate.
- Closing mid-session asks once: "Leave? Your answers so far are saved." Nothing is lost.
- An unfinished session can be resumed until the end of the learner's day. Today shows *Continue (8 left)* instead of *Start*.
- When it expires, unanswered cards are simply dropped: new words stay new and due words stay due (plan §5).
- Starting a session uses a client-generated id, so opening Today twice can never create two sessions.

### 6.4 Roots

When a word is introduced and the learner already knows another word from the same root family, the Intro card shows it: "Same root as вы́ход (exit), which you know." This is the product's signature: new words land next to old ones.

Root data depends on what M1a finds. If no usable source exists, the chip is hidden and nothing else changes.

---

## 7. Screens

Wireframe-level descriptions. The [clickable prototype](https://claude.ai/artifact/EiWTUMhEeowSJQpsmmpaBr) shows Today, a session, the end screen and word detail in the proposed visual style.

### 7.1 Welcome and onboarding (MVP)

Goal: studying within 60 seconds, no account needed.

1. **Welcome.** Wordmark, one line ("A few minutes a day, and the words stay."), *Start learning*, and a small *I have an account* link.
2. **Cyrillic.** "Can you read Cyrillic?" *Yes* / *A little* / *Not yet*. *Not yet* opens the alphabet primer (§7.1.1) before the first session.
3. **Starting point.** "How much Russian do you know?" *None* / *Some basics* / *I can hold a conversation*. This only seeds the level estimate, which corrects itself within a session or two.
4. **Daily goal.** 1, 2 or 3 sessions a day, with *Skip* (keeps 1).
5. **First session** starts straight away, anonymously.
6. After the first session's end screen: the **Save your progress** sheet (§7.9), dismissible.

Notifications permission (native) is asked after the second finished session, not during onboarding, with a reminder time picker.

#### 7.1.1 Alphabet primer (MVP, Default)

Five short lessons of six letters each, grouped by type: letters that look and sound like English (А, К, М, О, Т), false friends (В, Н, Р, С, У, Х), new shapes, and so on. Each lesson is a quick listen-and-pick drill and ends with three real words built from those letters. Logged as practice, not FSRS. Can be revisited from Profile.

### 7.2 Today (MVP)

Top to bottom:
- Date and streak (flame-free: a small row of seven day dots, filled for days studied).
- **Session card**, the one primary action: *Start* (or *Continue*), with the mix and estimated minutes. After the daily goal is met it becomes *Another round*, visually quieter.
- **Recall today** number with a small sparkline of the last 30 days.
- **Words to watch:** up to three words the learner recently forgot, each tappable to word detail.
- On web desktop, a right-hand column shows the stage distribution bar and saved words.

Empty states: first day ("Your first round is ready"), nothing due and new-word limit reached (§6.1), offline (native: "You're offline. Reviews need a connection for now.").

### 7.3 Study session (MVP)

- Thin progress bar at the top, a close (×) button, and nothing else in the chrome.
- The card fills the centre. The headword is set large in the display serif with the stressed vowel marked (acute accent and accent colour, see design system).
- Under the headword: part of speech and, where relevant, gender or aspect in small caps.
- *Show* sits at the bottom, in thumb reach. After reveal, the meaning and one example (Russian with stress, English below) slide up, and the two answer buttons replace *Show*.
- Answer buttons: *Forgot* on the left in the outlined "rust" style, *Remembered* on the right in solid green. Equal width; colour is never the only signal.
- After a Check, the correct option is outlined green and a wrong pick is struck through; the card advances automatically after 1.2 seconds (longer when the pick was wrong), or on tap.
- A failed submission shows an inline "Couldn't save, retrying" message and retries with the same idempotency key. It never fails silently.

### 7.4 Session end (MVP)

- "Round done." with cards answered and the remembered percentage.
- New words this round, as chips, each tappable to word detail.
- Recall today, before → after.
- Streak dots with today filled in.
- Buttons: *Another round* (secondary) and *Done* (primary).

### 7.5 Word detail (MVP)

Reachable from search, session end, Today, Progress and the *i* button on a revealed card.

1. **Header:** headword with stress, transliteration in muted text, speaker (normal and slow), *Save* toggle.
2. **Stage line:** "Solid · next review in about 12 days", or *Study this word* for a new word, which puts it at the front of the next session's new words.
3. **Meanings:** numbered senses with short glosses; part of speech; gender, animacy or aspect.
4. **Aspect pair** for verbs: "Perfective: сказа́ть".
5. **Forms:** collapsed by default. Nouns show a 6-case × singular/plural table, verbs show present/future and past, adjectives the long and short forms. Stressed vowels marked throughout.
6. **Root family** (§6.4): related words with their stage dots.
7. **Examples:** two to five sentences with stress marks, translations and audio.
8. *Report a problem* (v1), which goes to the admin queue.

### 7.6 Words (MVP: search, saved; v1: explore)

- **Search** is the first thing on the tab: one field, focused on open. It accepts Cyrillic with or without stress marks and ё, Latin transliteration ("privet", "zdravstvuy"), and English ("hello"). Results show headword, gloss and stage dot. Swiping or a *+* button adds a word to study.
- **Saved:** the learner's bookmarked words, sortable by date saved or stage.
- **Explore (v1):** curated sets (themes like Food, situations like At the doctor's). A set page lists its words with stage dots and *Add set to study*, which queues its unseen words as the next new words, in order.

### 7.7 Progress (MVP)

- **Recall today**, large, with a 90-day line.
- **Stage distribution** as one horizontal bar: Learning, Growing, Solid, Rooted.
- **Streak calendar:** a 16-week heatmap of sessions per day.
- **Level:** "You know roughly the top 1,500 words", with a short explanation of what that means.
- **Forecast:** reviews due over the next 7 days, as small bars.
- Tapping a stage lists its words.

### 7.8 Profile and settings

MVP: account status (anonymous or signed in), *Save your progress* if anonymous, appearance (system, light, dark), session length, daily goal, audio autoplay, reminder time (native), sign out, delete account.

v1 adds: **target recall** (80–95%, Default 90%, explained as "Higher means more reviews and fewer forgotten words"), type answers, listen cards, reset level estimate, alphabet primer, subscription management.

**Delete account** (required before native release) explains that learning data is deleted too, asks for confirmation by typing DELETE, and works for anonymous users as well.

### 7.9 Accounts (MVP)

- Everyone starts anonymous. Progress is real from the first answer.
- **Save your progress** sheet: *Continue with Apple*, *Continue with Google*, *Use email*. Linking keeps all progress (Better Auth anonymous linking).
- **Sign in** offers the same three options. Signing in on a device that has anonymous progress asks whether to merge it into the account (Default: yes).
- An expired or invalid session never wipes local progress or silently signs out an anonymous learner. The app shows "Reconnect" and keeps the anonymous identity until the learner chooses otherwise.
- **Social sign-in (Default):** Apple and Google in MVP. Apple is required on iOS once any third-party sign-in is offered.

### 7.10 Practice (v1)

A separate entry on Today when the daily goal is met, or when nothing is due. First mode: **Match**, pairing five Russian words with their meanings against a soft timer, drawn from Learning and Growing words. Logged to `practice_log` only. More modes (listening, root families) can follow.

### 7.11 Admin (v1, web only)

Not learner-facing, so it uses the same tokens with a denser layout and the default sans for everything. Screens follow plan §4: content editor with an approval queue, AI pipeline runs with per-item review, curated set editor with drag ordering, and learners list and detail. Every action is an `adminProcedure`.

---

## 8. Free and paid (Default, needs Vadim)

| | Free | Premium |
|---|---|---|
| Reviews | Unlimited, forever | Unlimited |
| New words | 5 a day | Unlimited (paced by the engine) |
| Search, word detail, audio | Yes | Yes |
| Explore sets | 3 starter sets | All |
| Practice modes, typing, listening | No | Yes |
| Price | | Vadim to set; 7-day free trial |

**Rule we keep regardless:** reviews are never paywalled. A learner who stops paying keeps every word they learned and can keep reviewing them.

The paywall appears only when a learner hits a premium feature or the new-word limit, never at launch and never mid-session. Entitlement is checked on the server (plan §6).

---

## 9. Decisions for Vadim

These change the product most. Everything else in this document is a Default that can be changed later without rework.

1. **Answer model.** Two-button self-grading plus multiple-choice checks (proposed, §4), or four-button grading, or typing by default.
2. **Launch learner.** Beginners who can read Cyrillic with an optional primer (proposed, §1 and §7.1.1), complete beginners with a full alphabet course, or intermediate learners only.
3. **Free and paid line.** As in §8, or a different split (for example, a time-limited trial with no free tier).
4. **Visual direction.** One of the three directions in [design-system.md](design-system.md#2-direction).

Also worth a look, though they don't block anything:
- Root families as the signature feature (§6.4). Depends on M1a finding root data.
- The forgiving streak (§5.2).
- English-only interface at launch.

---

## 10. What this feeds

| Milestone | Takes from this spec |
|---|---|
| M2 study engine | §4.3 mapping, §5.1 stage thresholds, §6.1 composition and caps, §4.3 repeat spacing |
| M3 study API | §4.4 undo correction, §6.3 resume and expiry, §7.3 retry behaviour |
| M4–M7 clients | §3 navigation, §7 screens, §4.5 keyboard and gestures, design-system.md |
| M1 content | §7.5 word detail fields, §6.4 root relations, §4.2 distractor rules |
| M10 payments | §8 |
