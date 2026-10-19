import type { CardWord, StudyCard } from "@rooted-ru/client/api";
import { markStudiedOnline } from "@rooted-ru/client/offline/store";
import { PROBLEM_COPY } from "@rooted-ru/client/online";
import type { LoadProblem } from "@rooted-ru/client/online";
import { feedbackLine } from "@rooted-ru/client/study/announce";
import { LEECH_HINT } from "@rooted-ru/client/study/pause";
import { currentCard, progress } from "@rooted-ru/client/study/state";
import type { StudyState } from "@rooted-ru/client/study/state";
import {
  UNDO_MS,
  useStudySession,
} from "@rooted-ru/client/study/use-study-session";
import { Button } from "@rooted-ru/ui/components/button";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  CirclePlus,
  Ear,
  Keyboard,
  ListChecks,
  Loader2,
  Repeat,
  RotateCcw,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { SpeakButton } from "@/components/speak-button";
import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { offlineClient, offlineStore } from "@/lib/offline";
import { outbox } from "@/lib/outbox";
import { say } from "@/lib/speech";
import { client, orpc, timeZone } from "@/utils/orpc";

import { ChoiceList } from "./choice-list";
import { ListenCard } from "./listen-card";
import { SessionEnd } from "./session-end";
import { SessionProgress } from "./session-progress";
import { TypeCard } from "./type-card";
import { Headword, WordMeaning } from "./word-face";

/** The round couldn't load or save: why, and what to do about it. */
function Failed({
  problem,
  retry,
}: {
  problem: LoadProblem | null;
  retry: () => void;
}) {
  const copy = PROBLEM_COPY[problem ?? "failed"];
  return (
    <div className="grid flex-1 place-content-center justify-items-center gap-4 text-center">
      <h1 className="font-headword text-[28px]/[1.3] font-semibold">
        {copy.title}
      </h1>
      <p className="text-muted-foreground max-w-sm text-[17px]/6">
        {copy.body}
      </p>
      <div className="grid gap-2">
        {problem === "empty" ? null : (
          <Button
            onClick={() => {
              if (problem === "signedOut") {
                authClient.$store.notify("$sessionSignal");
              }
              retry();
            }}
            size="lg"
          >
            {copy.action}
          </Button>
        )}
        <Button
          nativeButton={false}
          render={<Link to="/today" />}
          size="lg"
          variant={problem === "empty" ? "default" : "ghost"}
        >
          Back to Today
        </Button>
      </div>
    </div>
  );
}

/** How long Check feedback stays before moving on (product spec §7.3). */
const FEEDBACK_RIGHT_MS = 1200;
const FEEDBACK_WRONG_MS = 2600;

type Actions = ReturnType<typeof useStudySession>;

/** 1–4 picks an option on Check and Listen cards. */
function pickKey(key: string, actions: Actions, card: StudyCard): boolean {
  const index = Number(key) - 1;
  const valid = index >= 0 && index < (card.options?.length ?? 0);
  if (valid && (card.prompt === "check" || card.prompt === "listen")) {
    actions.answer({ choice: index, prompt: card.prompt });
  }
  return valid;
}

/** Handles a key on the current card; true if it was used. */
function cardKey(
  key: string,
  actions: Actions,
  card: StudyCard,
  state: StudyState
): boolean {
  const first = key === "1" || key === "arrowleft";
  const second = key === "2" || key === "arrowright";
  switch (card.prompt) {
    case "intro": {
      const know = second && card.source !== "repeat";
      if (first || know) {
        actions.answer({ choice: first ? "learn" : "know", prompt: "intro" });
      }
      return first || know;
    }
    case "check":
    case "listen": {
      return pickKey(key, actions, card);
    }
    case "type": {
      // The answer field has the keyboard.
      return false;
    }
    default: {
      break;
    }
  }
  if (!state.revealed) {
    const show = key === " " || key === "enter";
    if (show) {
      actions.reveal();
    }
    return show;
  }
  if (first || second) {
    actions.answer({ prompt: "recall", remembered: second });
  }
  return first || second;
}

/** Whether the word may be heard yet: Type cards hide it until answered. */
const audible = (card: StudyCard, state: StudyState) =>
  card.prompt !== "type" || state.feedback?.seq === card.seq;

/**
 * Keyboard (§4.5): Space shows, 1/← and 2/→ answer, 1–4 pick, A plays the
 * word (Shift+A slowly), Z undoes.
 */
function useStudyKeys(
  state: StudyState,
  actions: Actions,
  card: StudyCard | null,
  word: CardWord | undefined
) {
  const latest = useRef({ actions, card, state, word });
  useLayoutEffect(() => {
    latest.current = { actions, card, state, word };
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        target?.closest("input, textarea, [contenteditable]")
      ) {
        return;
      }
      const { actions: a, card: c, state: s, word: w } = latest.current;
      const key = event.key.toLowerCase();
      let used = false;
      if (key === "a" && c && w && audible(c, s)) {
        void say(w.lemma, { rate: event.shiftKey ? 0.5 : undefined });
        used = true;
      } else if (key === "z" && s.undo) {
        void a.undo();
        used = true;
      } else if (!c || s.pending) {
        used = false;
      } else if (s.feedback) {
        used = key === " " || key === "enter";
        if (used) {
          a.advance();
        }
      } else {
        used = cardKey(key, a, c, s);
      }
      if (used) {
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

const KIND = {
  check: { icon: ListChecks, label: "Quick check", tone: "text-primary" },
  intro: { icon: CirclePlus, label: "New word", tone: "text-stress" },
  listen: { icon: Ear, label: "Listen", tone: "text-primary" },
  recall: { icon: Repeat, label: "Review", tone: "text-primary" },
  type: { icon: Keyboard, label: "Type it", tone: "text-primary" },
} as const;

/** "New word", "Review" or "Quick check", above the headword. */
function CardKind({ prompt }: { prompt: StudyCard["prompt"] }) {
  const kind = KIND[prompt];
  const Glyph = kind.icon;
  return (
    <p
      className={`flex items-center gap-2 text-[15px] font-semibold ${kind.tone}`}
    >
      <Glyph aria-hidden className="size-4" strokeWidth={2} />
      {kind.label}
    </p>
  );
}

/** Intro and Recall cards: the learner says what they know. */
function SelfGraded({
  actions,
  card,
  state,
  word,
}: {
  actions: Actions;
  card: StudyCard;
  state: StudyState;
  word: CardWord;
}) {
  const busy = state.pending !== null;
  const showMeaning = card.prompt === "intro" || state.revealed;
  // Back after a missed "I know this" check: this time it's for learning.
  const relearn = card.prompt === "intro" && card.source === "repeat";
  return (
    <>
      <Headword word={word} />
      {showMeaning ? <WordMeaning word={word} /> : null}
      <div className="mt-auto grid grid-cols-2 gap-3">
        {card.prompt === "intro" ? (
          <>
            <Button
              className={relearn ? "col-span-2" : undefined}
              disabled={busy}
              onClick={() =>
                actions.answer({ choice: "learn", prompt: "intro" })
              }
              size="xl"
            >
              Learn it
            </Button>
            {relearn ? null : (
              <Button
                disabled={busy}
                onClick={() =>
                  actions.answer({ choice: "know", prompt: "intro" })
                }
                size="xl"
                variant="outline"
              >
                I know this
              </Button>
            )}
          </>
        ) : null}
        {card.prompt === "recall" && !state.revealed ? (
          <Button
            className="col-span-2"
            onClick={() => actions.reveal()}
            size="xl"
            variant="secondary"
          >
            Show meaning
            <kbd className="text-muted-foreground ml-1 hidden text-xs sm:inline">
              Space
            </kbd>
          </Button>
        ) : null}
        {card.prompt === "recall" && state.revealed ? (
          <>
            <Button
              disabled={busy}
              onClick={() =>
                actions.answer({ prompt: "recall", remembered: false })
              }
              size="xl"
              variant="forgot"
            >
              Forgot
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                actions.answer({ prompt: "recall", remembered: true })
              }
              size="xl"
            >
              Remembered
            </Button>
          </>
        ) : null}
      </div>
    </>
  );
}

function CardBody({
  actions,
  card,
  state,
  word,
}: {
  actions: Actions;
  card: StudyCard;
  state: StudyState;
  word: CardWord;
}) {
  const busy = state.pending !== null;
  const feedback = state.feedback?.seq === card.seq ? state.feedback : null;

  if (card.prompt === "type") {
    return (
      <TypeCard
        busy={busy}
        feedback={feedback}
        onAdvance={() => actions.advance()}
        onSubmit={(typed) => actions.answer({ prompt: "type", typed })}
        word={word}
      />
    );
  }

  if (card.prompt === "listen") {
    return (
      <ListenCard
        busy={busy}
        feedback={feedback}
        onAdvance={() => actions.advance()}
        onPick={(choice) => actions.answer({ choice, prompt: "listen" })}
        options={card.options ?? []}
        word={word}
      />
    );
  }

  if (card.prompt === "check") {
    return (
      <>
        <Headword word={word} />
        <div className="mt-auto grid gap-3">
          <p className="text-muted-foreground text-center text-[15px]">
            {feedback?.result.correct === false
              ? "Not quite. It’ll come round again in a moment."
              : "Which meaning is it?"}
          </p>
          <ChoiceList
            correctOption={feedback?.result.correctOption ?? null}
            disabled={busy}
            onPick={(choice) => actions.answer({ choice, prompt: "check" })}
            options={card.options ?? []}
            picked={feedback?.choice ?? null}
          />
          {feedback ? (
            <Button
              className="w-full"
              onClick={() => actions.advance()}
              size="lg"
              variant="ghost"
            >
              Continue
            </Button>
          ) : null}
        </div>
      </>
    );
  }

  return <SelfGraded actions={actions} card={card} state={state} word={word} />;
}

const QUIET_ACTION =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 relative rounded-md px-1 py-1.5 text-sm font-medium outline-none after:absolute after:-inset-x-2 after:-inset-y-2.5 after:content-[''] focus-visible:ring-2 disabled:opacity-50";

/**
 * Under the card: "Skip today", and for a word that keeps slipping, once
 * it's answered or shown, the offer to pause it.
 */
function SetAside({
  actions,
  card,
  state,
  word,
}: {
  actions: Actions;
  card: StudyCard;
  state: StudyState;
  word: CardWord;
}) {
  const [busy, setBusy] = useState(false);
  const shown = state.revealed || state.feedback?.seq === card.seq;
  const leech = word.leech && shown;
  const setAside = async (reason: "paused" | "today") => {
    setBusy(true);
    const done = await actions.setAside(reason);
    setBusy(false);
    if (done) {
      analytics().track("word_paused", { reason });
    } else {
      toast("Couldn’t skip that word", {
        description: "Check your connection and try again.",
      });
    }
  };
  // Setting a word aside reloads the round, so earlier answers land first.
  const disabled = busy || state.saving.length > 0;
  return (
    <div className="flex min-h-10 items-center gap-3 px-2 pt-2">
      <p className="text-muted-foreground flex-1 text-sm">
        {leech ? LEECH_HINT : null}
      </p>
      {leech ? (
        <button
          className={QUIET_ACTION}
          disabled={disabled}
          onClick={() => setAside("paused")}
          type="button"
        >
          Pause it
        </button>
      ) : null}
      <button
        className={QUIET_ACTION}
        disabled={disabled}
        onClick={() => setAside("today")}
        type="button"
      >
        Skip today
      </button>
    </div>
  );
}

/** Undo sits in the top bar for a few seconds after each answer (Z too). */
function UndoPill({
  fallback,
  state,
  undo,
}: {
  state: StudyState;
  undo: () => Promise<unknown>;
  /** What sits there when there's nothing to undo: the count. */
  fallback: ReactNode;
}) {
  const key = state.undo ? `${state.undo.seq}:${state.undo.at}` : null;
  // The answer this pill was hidden for, by a tap or by the window ending.
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  useEffect(() => {
    if (key === null) {
      return;
    }
    const timer = setTimeout(() => setHiddenFor(key), UNDO_MS);
    return () => clearTimeout(timer);
  }, [key]);
  const showing =
    key !== null && hiddenFor !== key && state.status === "studying";
  return (
    <span className="flex min-w-14 justify-end">
      {showing ? (
        <button
          className="bg-foreground/[0.07] hover:bg-foreground/10 focus-visible:ring-ring/50 animate-in fade-in flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium outline-none focus-visible:ring-2"
          onClick={() => {
            setHiddenFor(key);
            void undo();
          }}
          type="button"
        >
          <RotateCcw aria-hidden className="size-3.5" strokeWidth={2} />
          Undo
          <kbd className="text-muted-foreground hidden text-xs sm:inline">
            Z
          </kbd>
        </button>
      ) : (
        fallback
      )}
    </span>
  );
}

/** "Leave? Your answers so far are saved." Asked once per session. */
function LeaveDialog({ onCancel }: { onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      aria-labelledby="leave-title"
      className="bg-card text-foreground shadow-raised backdrop:bg-background/80 m-auto grid w-[calc(100%-2rem)] max-w-sm gap-4 rounded-xl border p-6 backdrop:backdrop-blur-sm"
      onCancel={onCancel}
      ref={ref}
    >
      <h2 className="text-xl font-semibold" id="leave-title">
        Leave?
      </h2>
      <p className="text-muted-foreground">
        Your answers so far are saved. You can pick this round up again today.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={onCancel} size="lg" variant="outline">
          Keep going
        </Button>
        <Button nativeButton={false} render={<Link to="/today" />} size="lg">
          Leave
        </Button>
      </div>
    </dialog>
  );
}

/** The card on top of the rest of the deck, and what sits under it. */
function CardStack({
  actions,
  card,
  hold,
  remaining,
  state,
  word,
}: {
  actions: Actions;
  card: StudyCard;
  hold: () => void;
  remaining: number;
  state: StudyState;
  word: CardWord;
}) {
  const held = useRef(hold);
  useLayoutEffect(() => {
    held.current = hold;
  });
  // Each new card (the section is keyed on it) takes focus, so a screen
  // reader starts there and the keyboard isn't left on the card that just
  // went; a typing field that focused itself keeps it. Tabbing into the
  // card holds its feedback.
  const mountCard = useCallback((node: HTMLElement | null) => {
    if (!node) {
      return;
    }
    if (!node.contains(document.activeElement)) {
      node.focus({ preventScroll: true });
    }
    const onFocusIn = (event: FocusEvent) => {
      if (
        event.target !== node &&
        event.target instanceof Element &&
        event.target.matches(":focus-visible")
      ) {
        held.current();
      }
    };
    node.addEventListener("focusin", onFocusIn);
    return () => node.removeEventListener("focusin", onFocusIn);
  }, []);
  return (
    <>
      <div className="relative mt-4 flex flex-1 flex-col pb-3">
        {remaining > 1 ? (
          <>
            <div
              aria-hidden
              className="bg-foreground/[0.06] absolute inset-x-6 bottom-0 h-12 rounded-[30px]"
            />
            <div
              aria-hidden
              className="bg-foreground/[0.04] absolute inset-x-3 bottom-1.5 h-12 rounded-[30px]"
            />
          </>
        ) : null}
        <section
          aria-label="Card"
          ref={mountCard}
          tabIndex={-1}
          className="bg-card animate-in fade-in zoom-in-95 slide-in-from-bottom-4 relative flex flex-1 flex-col gap-8 rounded-[30px] px-5 pt-6 pb-5 shadow-[0_1px_2px_rgba(28,33,29,0.06),0_12px_32px_rgba(28,33,29,0.08)] duration-300 outline-none sm:px-8"
          key={card.seq}
        >
          <div className="flex items-start justify-between">
            <CardKind prompt={card.prompt} />
            {card.prompt === "listen" || !audible(card, state) ? null : (
              <SpeakButton
                audio={word.audio}
                className="-mt-2 -mr-2"
                text={word.lemma}
              />
            )}
          </div>
          <CardBody actions={actions} card={card} state={state} word={word} />
        </section>
      </div>
      <SetAside actions={actions} card={card} state={state} word={word} />
    </>
  );
}

/** The answer's result in words, for the live region. */
function FeedbackLine({
  card,
  state,
  word,
}: {
  card: StudyCard | null;
  state: StudyState;
  word: CardWord | undefined;
}) {
  if (!(state.feedback && card && word)) {
    return null;
  }
  return (
    <span className="sr-only">
      {feedbackLine(state.feedback.result, card.options ?? [], word.lemma)}
    </span>
  );
}

/**
 * Check feedback moves on by itself; a wrong pick stays up longer, and a
 * typed answer that wasn't exact waits for the learner. Tabbing into the
 * card holds it there until Continue (WCAG 2.2.1).
 */
function useAutoAdvance(state: StudyState, advance: () => void) {
  const [heldSeq, setHeldSeq] = useState<number | null>(null);
  // By value: the server's copy of a result graded here replaces it, and
  // that mustn't restart the timer.
  const seq = state.feedback?.seq ?? null;
  const correct = state.feedback?.result.correct ?? null;
  const typed = state.feedback?.result.typed ?? null;
  useEffect(() => {
    if (seq === null || heldSeq === seq) {
      return;
    }
    if (typed && typed !== "exact") {
      return;
    }
    const timer = setTimeout(
      advance,
      correct === false ? FEEDBACK_WRONG_MS : FEEDBACK_RIGHT_MS
    );
    return () => clearTimeout(timer);
  }, [seq, correct, typed, heldSeq, advance]);
  return useCallback(() => {
    if (seq !== null) {
      setHeldSeq(seq);
    }
  }, [seq]);
}

/** The round's actions, online or from this browser's offline pack. */
function useRound(sessionId: string, zone: string, offline: boolean) {
  const queryClient = useQueryClient();
  const onSaved = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
    if (!offline) {
      // The offline pack no longer knows these words; Today replaces it.
      void markStudiedOnline(offlineStore);
    }
  }, [offline, queryClient]);
  const onUndoFailed = useCallback(() => {
    toast("Couldn’t undo", {
      description: "Check your connection and try again.",
    });
  }, []);
  return useStudySession({
    client: offline ? offlineClient : client,
    onSaved,
    onUndoFailed,
    outbox: offline ? undefined : outbox,
    sessionId,
    timeZone: zone,
  });
}

/** A full-screen study session: no rail, no tab bar, one close button. */
export function StudySession({
  offline = false,
  sessionId,
}: {
  sessionId: string;
  /** A round in this browser, from the offline pack, synced later. */
  offline?: boolean;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const zone = useMemo(() => timeZone(), []);
  // "Recall today, before → after" on the end screen: read once, before the
  // session's answers refresh the cached Today.
  const recallBefore = useMemo(
    () =>
      queryClient.getQueryData(
        orpc.study.today.queryKey({ input: { timeZone: zone } })
      )?.recallToday ?? null,
    [queryClient, zone]
  );
  const actions = useRound(sessionId, zone, offline);
  const { advance, state, undo } = actions;
  const card = currentCard(state);
  const word = card ? state.words[card.wordId] : undefined;
  const { done, total } = progress(state);
  useStudyKeys(state, actions, card, word);
  const profile = useQuery(orpc.profile.get.queryOptions());
  const autoplay = profile.data?.autoplay ?? true;

  // Audio plays by itself on new words, on reveal and on Listen cards (§4.6).
  const sound =
    card && word
      ? `${card.seq}:${card.prompt}:${state.revealed ? "shown" : "hidden"}`
      : null;
  const heard = useRef({ card, revealed: state.revealed, word });
  useLayoutEffect(() => {
    heard.current = { card, revealed: state.revealed, word };
  });
  // Keyed on `sound`, so each card and each reveal plays once.
  useEffect(() => {
    const { card: c, revealed, word: w } = heard.current;
    if (!(sound && w && c)) {
      return;
    }
    const plays =
      c.prompt === "listen" || (autoplay && (c.prompt === "intro" || revealed));
    if (plays) {
      void say(w.lemma);
    }
  }, [sound, autoplay]);

  const hold = useAutoAdvance(state, advance);

  if (state.status === "complete") {
    return (
      <SessionEnd offline={offline} recallBefore={recallBefore} state={state} />
    );
  }

  const close = () => {
    if (done > 0 && state.status === "studying") {
      setLeaving(true);
    } else {
      void navigate({ to: "/today" });
    }
  };

  return (
    <div className="mx-auto flex min-h-svh max-w-xl flex-col px-4 pt-3 pb-6 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          aria-label="Close round"
          className="bg-foreground/[0.07] hover:bg-foreground/10 focus-visible:ring-ring/50 grid size-9 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2"
          onClick={close}
          type="button"
        >
          <X aria-hidden className="size-4" strokeWidth={2.25} />
        </button>
        <SessionProgress done={done} total={total} />
        <UndoPill
          fallback={
            total > 0 ? (
              <span className="text-muted-foreground text-[15px] tabular-nums">
                {Math.min(done + 1, total)} of {total}
              </span>
            ) : null
          }
          state={state}
          undo={undo}
        />
      </div>
      <div
        aria-live="polite"
        className="text-muted-foreground min-h-6 text-center text-sm"
      >
        {state.save === "retrying" ? "Couldn't save, retrying…" : null}
        <FeedbackLine card={card} state={state} word={word} />
      </div>
      {state.status === "loading" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <Loader2
            aria-hidden
            className="text-muted-foreground size-6 animate-spin"
          />
          <output className="text-muted-foreground text-sm">
            Picking today’s words…
          </output>
        </div>
      ) : null}
      {state.status === "expired" ? (
        <div className="grid flex-1 place-content-center gap-4 text-center">
          <p className="text-lg">This round ended with the day.</p>
          <p className="text-muted-foreground">
            Unanswered words are waiting for the next one.
          </p>
          <Button nativeButton={false} render={<Link to="/today" />} size="lg">
            Back to Today
          </Button>
        </div>
      ) : null}
      {state.status === "error" ? (
        <Failed problem={state.problem} retry={actions.restart} />
      ) : null}
      {state.status === "studying" && card && word ? (
        <CardStack
          actions={actions}
          card={card}
          hold={hold}
          remaining={total - done}
          state={state}
          word={word}
        />
      ) : null}
      {leaving ? <LeaveDialog onCancel={() => setLeaving(false)} /> : null}
    </div>
  );
}
