# Study engine

`packages/study-engine`: pure scheduling and session building for Rooted Russian (plan §5, product spec §4–§6). No I/O and no clock: every function takes `now` and an `EngineConfig`, and the config's `version` is stored with each review.

| Export | What it does |
| --- | --- |
| `reviewWord(state, answer, now, config)` | Maps an answer (Intro, Check, Recall, Type, Listen) onto an FSRS rating and returns the new state, the `before` state for `review_log`, and any in-session repeat. |
| `mapAnswer(answer, hasState, config)` | The answer → rating table from product spec §4.3 on its own. |
| `buildSession({ now, dueStates, candidates, levelEstimate, constraints, config })` | Due reviews (lowest predicted recall first), then Learning checks, then new words near the learner's level, up to a cap paced by recent recall. |
| `shouldRepeat`, `repeatBudget`, `newWordCap` | Session pacing helpers. |
| `updateLevelEstimate`, `levelSignalFor`, `initialLevelEstimate`, `frontierRank` | Adaptive "you know roughly the top N words" estimate. |
| `deriveStage(state, config)` | New / Learning / Growing / Solid / Rooted, for display only. |
| `predictRecall`, `recallToday` | FSRS retrievability for one word, and the "Recall today" sum. |
| `createConfig(overrides)` | Defaults plus overrides (e.g. a learner's target recall), validated. |
| `fitWeights`, `replayMemory`, `MIN_FIT_REVIEWS` | Fits the FSRS weights to one learner's own rated reviews (at least 400), staying close to the defaults, and replays a word's memory under new weights. The hourly cron's `tune` job runs it weekly. |
| `withMemory(state, memory, config, now)` | A word's state with its memory recomputed (after a fit). Its next review can come sooner, never later. |
| `lateReview`, `isLate` | An answer older than the word's last review (an offline round synced late): rated and logged, but the schedule stays put. |
| `isLeech`, `stages` | A word forgotten so often that repetition isn't working, and the ordered stage list. |
| `knowProbability` | How likely a learner knows a word at a given frequency rank, for the level estimate. |
| `localDate`, `addLocalDays`, `endOfLocalDay`, `isTimeZone` | Days in the learner's own time zone, for streaks, Today and session expiry. |

## Rules it guarantees

- A word has no state until an answer rates it. An Intro alone, or a failed "I know this", leaves it stateless.
- Hard only comes from typing and Easy only from a verified "I know this", which also sets a minimum stability (21 days by default).
- Each new word reserves two slots in a session: its Intro and the Check that follows. Other repeats share a budget of 25% of the session length.
- Words sharing a `confusableKeys` entry (a spelling key, a root id) are never introduced in the same session and are kept apart in the card order.

## What callers provide

- `dueStates`: studied words with their `WordState`. Words that aren't due yet are ignored, so passing every studied word is fine.
- `candidates`: never-answered words with a `frequencyRank`, optional `confusableKeys`, and `queued: true` for words the learner asked for (they go first, in order).
- `constraints.recentRecall`: the share of recent rated answers that weren't Again, or `null` when there are too few.

## Tests

`pnpm test` runs unit tests for every function and a 90-day simulation (`packages/study-engine/src/simulation/`) with a synthetic learner. It checks that no studied word is ever stranded, abandoned new words come back, same-day repeats never push an interval out, new-word intake backs off when the fail rate rises, sessions stay within their budget, and the level estimate lands near the learner's real level.
