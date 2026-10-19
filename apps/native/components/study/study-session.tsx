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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Dialog, PressableFeedback, Spinner, useToast } from "heroui-native";
import {
  Check,
  CirclePlus,
  Ear,
  Eye,
  Keyboard,
  ListChecks,
  Repeat,
  RotateCcw,
  X,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  BackHandler,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  Keyframe,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SpeakButton } from "@/components/speak-button";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/icon-button";
import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { haptic } from "@/lib/haptics";
import { offlineClient, offlineStore } from "@/lib/offline";
import { outbox } from "@/lib/outbox";
import { useScreenReader } from "@/lib/screen-reader";
import { say } from "@/lib/speech";
import { client, orpc, timeZone } from "@/utils/orpc";

import { ChoiceList } from "./choice-list";
import { ListenFace } from "./listen-card";
import { SessionEnd } from "./session-end";
import { SwipeCard } from "./swipe-card";
import { TypeBar, TypeFace } from "./type-card";
import { Headword, WordMeaning } from "./word-face";

/** How long Check feedback stays before moving on (product spec §7.3). */
const FEEDBACK_RIGHT_MS = 1200;
const FEEDBACK_WRONG_MS = 2600;

// A round is a deck: the answered card is tossed off to the side and the
// next rises off the pile beneath. Reanimated skips layout animations under
// reduced motion.
const DEAL_IN = new Keyframe({
  0: { opacity: 0.4, transform: [{ translateY: 22 }, { scale: 0.94 }] },
  100: {
    easing: Easing.out(Easing.cubic),
    opacity: 1,
    transform: [{ translateY: 0 }, { scale: 1 }],
  },
}).duration(380);
const TOSS = new Keyframe({
  0: { opacity: 1, transform: [{ translateX: 0 }, { rotate: "0deg" }] },
  100: {
    easing: Easing.in(Easing.cubic),
    opacity: 0,
    transform: [{ translateX: -440 }, { rotate: "-9deg" }],
  },
}).duration(300);

const KIND: Record<
  StudyCard["prompt"],
  { label: string; icon: LucideIcon; tone: string }
> = {
  check: { icon: ListChecks, label: "Quick check", tone: "accent-primary" },
  intro: { icon: CirclePlus, label: "New word", tone: "accent-stress" },
  listen: { icon: Ear, label: "Listen", tone: "accent-primary" },
  recall: { icon: Repeat, label: "Review", tone: "accent-primary" },
  type: { icon: Keyboard, label: "Type it", tone: "accent-primary" },
};

const KIND_TEXT: Record<StudyCard["prompt"], string> = {
  check: "text-primary",
  intro: "text-stress",
  listen: "text-primary",
  recall: "text-primary",
  type: "text-primary",
};

type Actions = ReturnType<typeof useStudySession>;

const { tap } = haptic;

/** A revealed Recall card with no answer on its way can be swiped. */
const swipeable = (card: StudyCard, state: StudyState) =>
  card.prompt === "recall" &&
  state.revealed &&
  state.feedback === null &&
  state.pending === null;

/** The card on top of the deck: kind, headword, then the meaning. */
function CardFace({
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
  const showMeaning = card.prompt === "intro" || state.revealed;
  const canReveal = card.prompt === "recall" && !state.revealed;
  const kind = KIND[card.prompt];
  const feedback = state.feedback?.seq === card.seq ? state.feedback : null;
  // Type cards keep the word's sound back until they're answered.
  const audible =
    card.prompt !== "listen" && (card.prompt !== "type" || feedback !== null);
  return (
    <Pressable
      accessibilityHint={canReveal ? "Shows the meaning" : undefined}
      className="bg-card border-border flex-1 rounded-[30px] border"
      disabled={!canReveal}
      onPress={() => {
        tap();
        actions.reveal();
      }}
      style={{ boxShadow: "0 10px 30px rgba(28,33,29,0.08)" }}
    >
      <ScrollView
        contentContainerClassName="grow px-6 pt-[26px] pb-6"
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row items-center gap-[7px]">
          <Icon
            colorClassName={kind.tone}
            icon={kind.icon}
            size={15}
            strokeWidth={2}
          />
          <Text
            className={`font-sans-semibold text-[13px] ${KIND_TEXT[card.prompt]}`}
          >
            {kind.label}
          </Text>
        </View>
        {card.prompt === "type" ? (
          <TypeFace feedback={feedback} word={word} />
        ) : null}
        {card.prompt === "listen" ? (
          <ListenFace answered={feedback !== null} word={word} />
        ) : null}
        {card.prompt === "type" || card.prompt === "listen" ? null : (
          <View
            className={
              showMeaning ? "pt-10 pb-[26px]" : "flex-1 justify-center pb-10"
            }
          >
            <Headword word={word} />
          </View>
        )}
        {showMeaning ? (
          <>
            <View className="bg-border mb-[22px] h-px" />
            <WordMeaning word={word} />
          </>
        ) : null}
        {canReveal ? (
          <Text className="text-muted-foreground text-center font-sans text-[14px]">
            Recall it, then tap the card
          </Text>
        ) : null}
      </ScrollView>
      {audible ? (
        <SpeakButton
          audio={word.audio}
          className="absolute right-3.5 bottom-3.5"
          text={word.lemma}
        />
      ) : null}
    </Pressable>
  );
}

/** The meanings to pick from under a Check or Listen card. */
function PickBar({
  actions,
  busy,
  feedback,
  options,
  prompt,
}: {
  actions: Actions;
  busy: boolean;
  feedback: StudyState["feedback"];
  options: NonNullable<StudyCard["options"]>;
  prompt: "check" | "listen";
}) {
  return (
    <View className="gap-3">
      <Text
        accessibilityLiveRegion="polite"
        className="text-muted-foreground font-sans-medium text-center text-sm"
      >
        {feedback?.result.correct === false
          ? "Not quite. It'll come round again in a moment."
          : null}
        {feedback?.result.correct === false || prompt === "listen"
          ? null
          : "Which meaning is it?"}
        {feedback?.result.correct !== false && prompt === "listen"
          ? "What did you hear?"
          : null}
      </Text>
      <ChoiceList
        correctOption={feedback?.result.correctOption ?? null}
        disabled={busy}
        onPick={(choice) => {
          tap();
          actions.answer({ choice, prompt });
        }}
        options={options}
        picked={feedback?.choice ?? null}
      />
      {feedback ? (
        <BigButton
          label="Continue"
          onPress={() => actions.advance()}
          variant="secondary"
        />
      ) : null}
    </View>
  );
}

/** The fixed bar under the word: what you can do with this card. */
function AnswerBar({
  actions,
  card,
  state,
}: {
  actions: Actions;
  card: StudyCard;
  state: StudyState;
}) {
  const busy = state.pending !== null;
  const feedback = state.feedback?.seq === card.seq ? state.feedback : null;
  if (card.prompt === "type") {
    return (
      <TypeBar
        busy={busy}
        feedback={feedback}
        key={card.seq}
        onAdvance={() => actions.advance()}
        onSubmit={(typed) => {
          tap();
          actions.answer({ prompt: "type", typed });
        }}
      />
    );
  }
  if (card.prompt === "check" || card.prompt === "listen") {
    return (
      <PickBar
        actions={actions}
        busy={busy}
        feedback={feedback}
        prompt={card.prompt}
        options={card.options ?? []}
      />
    );
  }
  if (card.prompt === "intro") {
    return (
      <View className="flex-row gap-3">
        {/* Back after a missed "I know this" check: this time it's for learning. */}
        {card.source === "repeat" ? null : (
          <BigButton
            className="flex-1"
            isDisabled={busy}
            label="I know this"
            onPress={() => {
              tap();
              actions.answer({ choice: "know", prompt: "intro" });
            }}
            variant="outline"
          />
        )}
        <BigButton
          className="flex-1"
          isDisabled={busy}
          label="Learn it"
          onPress={() => {
            tap();
            actions.answer({ choice: "learn", prompt: "intro" });
          }}
        />
      </View>
    );
  }
  if (!state.revealed) {
    return (
      <BigButton
        icon={Eye}
        label="Show meaning"
        onPress={() => {
          tap();
          actions.reveal();
        }}
        variant="secondary"
      />
    );
  }
  return (
    <View className="flex-row gap-3">
      <BigButton
        className="flex-1"
        icon={X}
        isDisabled={busy}
        label="Forgot"
        onPress={() => {
          tap();
          actions.answer({ prompt: "recall", remembered: false });
        }}
        variant="forgot"
      />
      <BigButton
        className="flex-1"
        icon={Check}
        isDisabled={busy}
        label="Remembered"
        onPress={() => {
          tap();
          actions.answer({ prompt: "recall", remembered: true });
        }}
      />
    </View>
  );
}

function Notice({ body, title }: { title: string; body: string }) {
  return (
    <View className="flex-1 justify-center gap-3 px-6">
      <Text className="font-sans-semibold text-foreground text-center text-xl">
        {title}
      </Text>
      <Text className="text-muted-foreground mb-4 text-center font-sans text-[15px]">
        {body}
      </Text>
      <BigButton
        label="Back to Today"
        onPress={() => router.dismissTo("/today")}
      />
    </View>
  );
}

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
    <View className="flex-1 justify-center gap-3 px-6">
      <Text className="font-sans-semibold text-foreground text-center text-xl">
        {copy.title}
      </Text>
      <Text className="text-muted-foreground mb-4 text-center font-sans text-[15px]">
        {copy.body}
      </Text>
      {problem === "empty" ? null : (
        <BigButton
          label={copy.action}
          onPress={() => {
            if (problem === "signedOut") {
              authClient.$store.notify("$sessionSignal");
            }
            retry();
          }}
        />
      )}
      <BigButton
        label="Back to Today"
        onPress={() => router.dismissTo("/today")}
        variant={problem === "empty" ? "primary" : "secondary"}
      />
    </View>
  );
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const share = total > 0 ? done / total : 0;
  const fill = useAnimatedStyle(() => ({
    width: withTiming(`${share * 100}%`, {
      duration: 360,
      easing: Easing.out(Easing.cubic),
    }),
  }));
  return (
    <View
      accessibilityLabel="Round progress"
      accessibilityRole="progressbar"
      accessibilityValue={{ max: total, min: 0, now: done }}
      className="bg-foreground/8 h-1.5 flex-1 overflow-hidden rounded-full"
    >
      <Animated.View className="bg-primary h-1.5 rounded-full" style={fill} />
    </View>
  );
}

/** Undo sits in the top bar for a few seconds after each answer. */
function UndoPill({
  fallback,
  state,
  undo,
}: {
  state: StudyState;
  undo: () => Promise<unknown>;
  /** What sits there when there's nothing to undo: the count. */
  fallback: React.ReactNode;
}) {
  const key = state.undo ? `${state.undo.seq}:${state.undo.at}` : null;
  // The answer this pill was hidden for, by a tap or by the undo window ending.
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  useEffect(() => {
    if (key === null) {
      return;
    }
    const timer = setTimeout(() => setHiddenFor(key), UNDO_MS);
    return () => clearTimeout(timer);
  }, [key]);
  if (key === null || hiddenFor === key) {
    return fallback;
  }
  return (
    <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut}>
      <PressableFeedback
        accessibilityLabel="Undo last answer"
        accessibilityRole="button"
        className="bg-foreground/7 h-9 flex-row items-center gap-1.5 rounded-full px-3"
        onPress={() => {
          tap();
          setHiddenFor(key);
          void undo();
        }}
      >
        <Icon icon={RotateCcw} size={14} strokeWidth={2} />
        <Text className="text-foreground font-sans-medium text-[13px]">
          Undo
        </Text>
      </PressableFeedback>
    </Animated.View>
  );
}

/** "Leave?" in the app's own dialog, not the platform alert. */
function LeaveDialog({
  isOpen,
  onOpenChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay />
        <Dialog.Content className="gap-2 rounded-[24px] p-6">
          <Dialog.Title className="font-sans-semibold text-xl">
            Leave this round?
          </Dialog.Title>
          <Dialog.Description className="font-sans text-[15px]">
            Your answers so far are saved. You can pick it up again today.
          </Dialog.Description>
          <View className="mt-4 gap-2">
            <BigButton label="Keep going" onPress={() => onOpenChange(false)} />
            <BigButton
              label="Leave"
              onPress={() => {
                onOpenChange(false);
                router.dismissTo("/today");
              }}
              variant="secondary"
            />
          </View>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}

function QuietAction({
  disabled,
  label,
  onPress,
}: {
  disabled: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className="min-h-11 justify-center px-1.5 active:opacity-60"
      disabled={disabled}
      onPress={onPress}
    >
      <Text className="text-muted-foreground font-sans-medium text-[14px]">
        {label}
      </Text>
    </Pressable>
  );
}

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
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const shown = state.revealed || state.feedback?.seq === card.seq;
  const leech = word.leech && shown;
  const setAside = async (reason: "paused" | "today") => {
    setBusy(true);
    const done = await actions.setAside(reason);
    setBusy(false);
    if (done) {
      analytics.track("word_paused", { reason });
    } else {
      toast.show({
        description: "Check your connection and try again.",
        label: "Couldn’t skip that word",
        variant: "danger",
      });
    }
  };
  // Setting a word aside reloads the round, so earlier answers land first.
  const disabled = busy || state.saving.length > 0;
  return (
    <View className="flex-row items-center gap-2 px-5">
      <Text className="text-muted-foreground flex-1 font-sans text-[14px]">
        {leech ? LEECH_HINT : ""}
      </Text>
      {leech ? (
        <QuietAction
          disabled={disabled}
          label="Pause it"
          onPress={() => setAside("paused")}
        />
      ) : null}
      <QuietAction
        disabled={disabled}
        label="Skip today"
        onPress={() => setAside("today")}
      />
    </View>
  );
}

/** The round's actions, online or from the offline pack. */
function useRound(sessionId: string, zone: string, offline: boolean) {
  const queryClient = useQueryClient();
  const onSaved = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
    if (!offline) {
      // The offline pack no longer knows these words; Today replaces it.
      void markStudiedOnline(offlineStore);
    }
  }, [offline, queryClient]);
  const { toast } = useToast();
  const onUndoFailed = useCallback(() => {
    toast.show({
      description: "Check your connection and try again.",
      label: "Couldn’t undo",
      variant: "danger",
    });
  }, [toast]);
  return useStudySession({
    client: offline ? offlineClient : client,
    onSaved,
    onUndoFailed,
    outbox: offline ? undefined : outbox,
    sessionId,
    timeZone: zone,
  });
}

/**
 * Feedback: a haptic for the result, then it moves on by itself, unless a
 * typed answer wasn't exact and the learner should look at the word. A
 * screen reader hears the result and moves on with Continue.
 */
function useFeedback(
  state: StudyState,
  card: StudyCard | null,
  word: CardWord | undefined,
  advance: () => void,
  screenReader: boolean
) {
  const spoken = useRef({ card, word });
  useLayoutEffect(() => {
    spoken.current = { card, word };
  });
  // By value: the server's copy of a result graded here replaces it, and
  // that mustn't buzz again or restart the timer.
  const feedbackSeq = state.feedback?.seq ?? null;
  const correct = state.feedback?.result.correct ?? null;
  const correctOption = state.feedback?.result.correctOption ?? null;
  const typed = state.feedback?.result.typed ?? null;
  useEffect(() => {
    if (feedbackSeq === null) {
      return;
    }
    const wrong = correct === false || (typed !== null && typed !== "exact");
    if (wrong) {
      haptic.warning();
    } else {
      haptic.success();
    }
    const { card: c, word: w } = spoken.current;
    if (screenReader && c && w) {
      AccessibilityInfo.announceForAccessibility(
        feedbackLine(
          { correct, correctOption, typed },
          c.options ?? [],
          w.lemma
        )
      );
      return;
    }
    if (typed && typed !== "exact") {
      return;
    }
    const timer = setTimeout(
      advance,
      wrong ? FEEDBACK_WRONG_MS : FEEDBACK_RIGHT_MS
    );
    return () => clearTimeout(timer);
  }, [feedbackSeq, correct, correctOption, typed, advance, screenReader]);
}

/** A full-screen study session: no tab bar, one close button. */
export function StudySession({
  offline = false,
  sessionId,
}: {
  sessionId: string;
  /** A round on the device, from the offline pack, synced later. */
  offline?: boolean;
}) {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const zone = useMemo(() => timeZone(), []);
  const [leaving, setLeaving] = useState(false);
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

  const screenReader = useScreenReader();
  useFeedback(state, card, word, advance, screenReader);

  const studying = state.status === "studying";
  const answeredSome = done > 0 && studying;
  const close = useCallback(() => {
    if (answeredSome) {
      setLeaving(true);
      return;
    }
    router.dismissTo("/today");
  }, [answeredSome]);

  // Android back asks the same question as the close button.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  if (state.status === "complete") {
    return (
      <SessionEnd offline={offline} recallBefore={recallBefore} state={state} />
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" className="bg-background flex-1">
      <View
        className="flex-1"
        style={{
          paddingBottom: insets.bottom + 12,
          paddingTop: insets.top + 4,
        }}
      >
        <View className="h-12 flex-row items-center gap-3.5 px-4">
          <IconButton icon={X} label="Close round" onPress={close} size={16} />
          <ProgressBar done={done} total={total} />
          <View className="min-w-[56px] items-end">
            {studying ? (
              <UndoPill
                fallback={
                  <Text className="text-muted-foreground font-sans-medium text-[15px]">
                    {Math.min(done + 1, total)} of {total}
                  </Text>
                }
                state={state}
                undo={undo}
              />
            ) : null}
          </View>
        </View>
        {state.save === "retrying" ? (
          <Text
            accessibilityLiveRegion="polite"
            className="text-muted-foreground text-center font-sans text-[13px]"
          >
            Couldn’t save, retrying…
          </Text>
        ) : null}

        {state.status === "loading" ? (
          <View className="flex-1 items-center justify-center gap-3">
            <Spinner />
            <Text className="text-muted-foreground font-sans text-[14px]">
              Picking today’s words…
            </Text>
          </View>
        ) : null}
        {state.status === "expired" ? (
          <Notice
            body="Unanswered words are waiting for the next one."
            title="This round ended with the day."
          />
        ) : null}
        {state.status === "error" ? (
          <Failed problem={state.problem} retry={actions.restart} />
        ) : null}

        {studying && card && word ? (
          <>
            <View className="flex-1 px-4 pt-[18px] pb-3.5">
              {/* The rest of the deck, peeking out under the top card. */}
              {total - done > 1 ? (
                <>
                  <View
                    aria-hidden
                    className="bg-foreground/5 absolute inset-x-10 top-10 bottom-0 rounded-[30px]"
                  />
                  <View
                    aria-hidden
                    className="bg-foreground/4 absolute inset-x-7 top-[30px] bottom-[7px] rounded-[30px]"
                  />
                </>
              ) : null}
              <Animated.View
                className="flex-1"
                entering={DEAL_IN}
                exiting={TOSS}
                key={card.seq}
              >
                <SwipeCard
                  enabled={swipeable(card, state)}
                  onSwipe={(remembered) => {
                    tap();
                    actions.answer({ prompt: "recall", remembered });
                  }}
                >
                  <CardFace
                    actions={actions}
                    card={card}
                    state={state}
                    word={word}
                  />
                </SwipeCard>
              </Animated.View>
            </View>
            <SetAside actions={actions} card={card} state={state} word={word} />
            <View className="px-4 pt-2">
              <AnswerBar actions={actions} card={card} state={state} />
            </View>
          </>
        ) : null}
        <LeaveDialog isOpen={leaving} onOpenChange={setLeaving} />
      </View>
    </KeyboardAvoidingView>
  );
}
