import type { CardWord, StudyCard } from "@rooted-ru/client/api";
import { currentCard, progress } from "@rooted-ru/client/study/state";
import type { StudyState } from "@rooted-ru/client/study/state";
import {
  UNDO_MS,
  useStudySession,
} from "@rooted-ru/client/study/use-study-session";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Button, Spinner, useToast } from "heroui-native";
import { X } from "lucide-react-native";
import { useCallback, useEffect, useMemo } from "react";
import { Alert, BackHandler, Pressable, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCSSVariable } from "uniwind";

import { client, orpc, timeZone } from "@/utils/orpc";

import { ChoiceList } from "./choice-list";
import { SessionEnd } from "./session-end";
import { Headword, WordMeaning } from "./word-face";

/** How long Check feedback stays before moving on (product spec §7.3). */
const FEEDBACK_RIGHT_MS = 1200;
const FEEDBACK_WRONG_MS = 2600;

type Actions = ReturnType<typeof useStudySession>;

function tap() {
  void Haptics.selectionAsync();
}

function CheckBody({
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
  const feedback = state.feedback?.seq === card.seq ? state.feedback : null;
  return (
    <>
      <Headword word={word} />
      <View className="mt-auto gap-3">
        <Text
          accessibilityLiveRegion="polite"
          className="text-muted-foreground text-center font-sans text-sm"
        >
          {feedback?.result.correct === false
            ? "Not quite. It'll come round again in a moment."
            : "What does it mean?"}
        </Text>
        <ChoiceList
          correctOption={feedback?.result.correctOption ?? null}
          disabled={state.pending !== null}
          onPick={(choice) => {
            tap();
            actions.answer({ choice, prompt: "check" });
          }}
          options={card.options ?? []}
          picked={feedback?.choice ?? null}
        />
        {feedback ? (
          <Button onPress={() => actions.advance()} size="lg" variant="ghost">
            <Button.Label>Continue</Button.Label>
          </Button>
        ) : null}
      </View>
    </>
  );
}

function AnswerButtons({
  actions,
  card,
  state,
}: {
  actions: Actions;
  card: StudyCard;
  state: StudyState;
}) {
  const busy = state.pending !== null;
  if (card.prompt === "intro") {
    return (
      <>
        <Button
          className="flex-1"
          isDisabled={busy}
          onPress={() => {
            tap();
            actions.answer({ choice: "learn", prompt: "intro" });
          }}
          size="lg"
        >
          <Button.Label>Learn it</Button.Label>
        </Button>
        <Button
          className="flex-1"
          isDisabled={busy}
          onPress={() => {
            tap();
            actions.answer({ choice: "know", prompt: "intro" });
          }}
          size="lg"
          variant="outline"
        >
          <Button.Label>I know this</Button.Label>
        </Button>
      </>
    );
  }
  if (!state.revealed) {
    return (
      <Button
        className="flex-1"
        onPress={() => {
          tap();
          actions.reveal();
        }}
        size="lg"
        variant="secondary"
      >
        <Button.Label>Show</Button.Label>
      </Button>
    );
  }
  return (
    <>
      <Button
        className="flex-1"
        isDisabled={busy}
        onPress={() => {
          tap();
          actions.answer({ prompt: "recall", remembered: false });
        }}
        size="lg"
        variant="danger-soft"
      >
        <Button.Label>Forgot</Button.Label>
      </Button>
      <Button
        className="flex-1"
        isDisabled={busy}
        onPress={() => {
          tap();
          actions.answer({ prompt: "recall", remembered: true });
        }}
        size="lg"
      >
        <Button.Label>Remembered</Button.Label>
      </Button>
    </>
  );
}

function CardBody(props: {
  actions: Actions;
  card: StudyCard;
  state: StudyState;
  word: CardWord;
}) {
  const { card, state, word } = props;
  if (card.prompt === "check") {
    return <CheckBody {...props} />;
  }
  const showMeaning = card.prompt === "intro" || state.revealed;
  return (
    <>
      <Headword word={word} />
      {showMeaning ? <WordMeaning word={word} /> : null}
      <View className="mt-auto flex-row gap-3">
        <AnswerButtons {...props} />
      </View>
    </>
  );
}

function Notice({ body, title }: { title: string; body: string }) {
  return (
    <View className="flex-1 justify-center gap-4 px-2">
      <Text className="text-foreground text-center font-sans text-lg">
        {title}
      </Text>
      <Text className="text-muted-foreground text-center font-sans">
        {body}
      </Text>
      <Button onPress={() => router.dismissTo("/today")} size="lg">
        <Button.Label>Back to Today</Button.Label>
      </Button>
    </View>
  );
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const share = total > 0 ? done / total : 0;
  return (
    <View
      accessibilityLabel="Session progress"
      accessibilityRole="progressbar"
      accessibilityValue={{ max: total, min: 0, now: done }}
      className="bg-default h-1 flex-1 overflow-hidden rounded-full"
    >
      <View
        className="bg-primary h-1 rounded-full"
        style={{ width: `${share * 100}%` }}
      />
    </View>
  );
}

/** A full-screen study session: no tab bar, one close button. */
export function StudySession({ sessionId }: { sessionId: string }) {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { toast } = useToast();
  const muted = useCSSVariable("--muted");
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
  const onSaved = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
  }, [queryClient]);
  const actions = useStudySession({
    client,
    onSaved,
    sessionId,
    timeZone: zone,
  });
  const { advance, state, undo } = actions;
  const card = currentCard(state);
  const word = card ? state.words[card.wordId] : undefined;
  const { done, total } = progress(state);

  // Check feedback: a haptic for the result, then it moves on by itself.
  useEffect(() => {
    if (!state.feedback) {
      return;
    }
    const wrong = state.feedback.result.correct === false;
    void Haptics.notificationAsync(
      wrong
        ? Haptics.NotificationFeedbackType.Warning
        : Haptics.NotificationFeedbackType.Success
    );
    const timer = setTimeout(
      advance,
      wrong ? FEEDBACK_WRONG_MS : FEEDBACK_RIGHT_MS
    );
    return () => clearTimeout(timer);
  }, [state.feedback, advance]);

  // Undo toast after each answer that can still be undone.
  const undoKey = state.undo ? `${state.undo.seq}:${state.undo.at}` : null;
  const studying = state.status === "studying";
  useEffect(() => {
    if (undoKey === null || !studying) {
      return;
    }
    const id = toast.show({
      actionLabel: "Undo",
      duration: UNDO_MS,
      id: "undo",
      label: "Answer saved",
      onActionPress: ({ hide }) => {
        hide("undo");
        void undo();
      },
    });
    return () => toast.hide(id);
  }, [undoKey, studying, undo, toast]);

  const answeredSome = done > 0 && studying;
  const close = useCallback(() => {
    if (!answeredSome) {
      router.dismissTo("/today");
      return;
    }
    Alert.alert(
      "Leave?",
      "Your answers so far are saved. You can pick this round up again today.",
      [
        { style: "cancel", text: "Keep going" },
        { onPress: () => router.dismissTo("/today"), text: "Leave" },
      ]
    );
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
    return <SessionEnd recallBefore={recallBefore} state={state} />;
  }

  return (
    <View
      className="bg-background flex-1 px-4"
      style={{ paddingBottom: insets.bottom + 16, paddingTop: insets.top + 8 }}
    >
      <View className="flex-row items-center gap-3">
        <ProgressBar done={done} total={total} />
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          className="size-11 items-center justify-center rounded-full active:opacity-60"
          hitSlop={8}
          onPress={close}
        >
          <X color={String(muted)} size={22} />
        </Pressable>
      </View>
      <Text
        accessibilityLiveRegion="polite"
        className="text-muted-foreground min-h-6 text-center font-sans text-sm"
      >
        {state.save === "retrying" ? "Couldn't save, retrying…" : ""}
      </Text>
      {state.status === "loading" ? (
        <View className="flex-1 items-center justify-center">
          <Spinner />
        </View>
      ) : null}
      {state.status === "expired" ? (
        <Notice
          body="Unanswered words are waiting for the next one."
          title="This round ended with the day."
        />
      ) : null}
      {state.status === "error" ? (
        <Notice body={state.error ?? ""} title="Something went wrong." />
      ) : null}
      {studying && card && word ? (
        <Animated.View
          className="bg-card border-border mt-2 flex-1 gap-8 rounded-xl border px-5 pt-10 pb-5"
          entering={FadeIn.duration(200)}
          key={card.seq}
        >
          <CardBody actions={actions} card={card} state={state} word={word} />
        </Animated.View>
      ) : null}
    </View>
  );
}
