import type {
  ChoiceQuestion,
  PracticeMode,
  QuizQuestion,
  StressQuestion,
} from "@rooted-ru/client/practice/modes";
import {
  answerText,
  isRight,
  newQuiz,
  quizMisses,
  quizReducer,
  quizScore,
} from "@rooted-ru/client/practice/quiz";
import type { RoundResult } from "@rooted-ru/client/practice/use-practice-round";
import * as Haptics from "expo-haptics";
import { cn, PressableFeedback } from "heroui-native";
import { Check, X } from "lucide-react-native";
import { useEffect, useReducer, useEffectEvent } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";

import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";

import { Finished, ModeHeading, PracticeFrame } from "./practice-shell";

// The quiz modes (docs/practice-modes.md): one question at a time, a pick,
// the answer and why, then Continue.

const GAP = "___";

/** The gap: blank until answered, then the right answer. */
function Gap({ answer }: { answer: string | null }) {
  if (!answer) {
    return <Text className="text-muted-foreground"> ______ </Text>;
  }
  return (
    <Text className="text-primary underline">
      <Stressed text={answer} />
    </Text>
  );
}

function Gapped({ answer, text }: { text: string; answer: string | null }) {
  const parts = text.split(GAP);
  return (
    <Text className="font-headword text-foreground text-[28px] leading-[42px]">
      {parts.map((part, index) => (
        <Text key={index}>
          <Stressed text={part} />
          {index < parts.length - 1 ? <Gap answer={answer} /> : null}
        </Text>
      ))}
    </Text>
  );
}

function ChoiceView({
  pick,
  picked,
  question,
}: {
  question: ChoiceQuestion;
  picked: number | null;
  pick: (index: number) => void;
}) {
  const answered = picked !== null;
  return (
    <View className="gap-6">
      <View className="gap-1.5">
        <Gapped
          answer={answered ? answerText(question) : null}
          text={question.ru}
        />
        {question.en ? (
          <Text className="text-muted-foreground font-sans text-[17px] leading-[24px]">
            {question.en}
          </Text>
        ) : null}
        {question.hint ? (
          <Text className="text-foreground font-sans text-[15px] leading-[21px]">
            {question.hint}
          </Text>
        ) : null}
      </View>
      <View className="gap-2.5">
        {question.options.map((option, index) => {
          const right = question.answers.includes(index);
          const chosen = picked === index;
          return (
            <PressableFeedback
              accessibilityLabel={option}
              accessibilityRole="button"
              accessibilityState={{ disabled: answered, selected: chosen }}
              className={cn(
                "min-h-[60px] flex-row items-center gap-3 rounded-[16px] border-2 px-4 py-2.5",
                !answered && "bg-card border-transparent",
                answered && right && "border-primary bg-primary/10",
                answered && chosen && !right && "border-forgot bg-forgot/10",
                answered &&
                  !right &&
                  !chosen &&
                  "bg-card border-transparent opacity-50"
              )}
              isDisabled={answered}
              key={option}
              onPress={() => pick(index)}
            >
              <Stressed
                className="font-headword text-foreground flex-1 text-[20px] leading-[30px]"
                text={option}
              />
              {answered && right ? (
                <Icon colorClassName="accent-primary" icon={Check} size={20} />
              ) : null}
              {answered && chosen && !right ? (
                <Icon colorClassName="accent-forgot" icon={X} size={20} />
              ) : null}
            </PressableFeedback>
          );
        })}
      </View>
    </View>
  );
}

function StressView({
  pick,
  picked,
  question,
}: {
  question: StressQuestion;
  picked: number | null;
  pick: (index: number) => void;
}) {
  const answered = picked !== null;
  const letters = [...question.text];
  return (
    <View className="gap-4">
      <View className="flex-row flex-wrap justify-center py-8">
        {letters.map((letter, index) => {
          const right = question.answers.includes(index);
          if (!question.vowels.includes(index)) {
            return (
              <Text
                className="font-headword text-foreground py-[10px] text-[44px] leading-[56px]"
                key={index}
              >
                {letter}
              </Text>
            );
          }
          return (
            <PressableFeedback
              accessibilityLabel={`${letter}, letter ${index + 1}`}
              accessibilityRole="button"
              className={cn(
                "rounded-[12px] border-2 px-0.5 py-2",
                !answered && "bg-primary/8 border-transparent",
                answered && right && "border-transparent",
                answered && picked === index && !right && "border-forgot",
                answered && picked !== index && !right && "border-transparent"
              )}
              isDisabled={answered}
              key={index}
              onPress={() => pick(index)}
            >
              <Text
                className={cn(
                  "font-headword text-[44px] leading-[56px]",
                  answered && right ? "text-stress" : "text-foreground",
                  answered && picked === index && !right && "text-forgot"
                )}
              >
                {letter}
                {answered && right ? "́" : ""}
              </Text>
            </PressableFeedback>
          );
        })}
      </View>
      <Text className="text-muted-foreground text-center font-sans text-[17px] leading-[24px]">
        {question.en}
      </Text>
    </View>
  );
}

function Feedback({
  picked,
  question,
}: {
  question: QuizQuestion;
  picked: number;
}) {
  const right = isRight(question, picked);
  const explain = question.kind === "choice" ? question.explain : null;
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      className={cn(
        "gap-1 rounded-2xl px-4 py-3",
        right ? "bg-primary/10" : "bg-forgot/10"
      )}
      entering={FadeInDown.duration(200)}
    >
      <Text
        className={cn(
          "font-sans-semibold text-[17px] leading-[24px]",
          right ? "text-primary" : "text-forgot"
        )}
      >
        {right ? "Right." : "Not quite. "}
        {right ? null : (
          <Text className="text-foreground font-sans">
            It’s{" "}
            <Stressed className="font-headword" text={answerText(question)} />
          </Text>
        )}
      </Text>
      {explain ? (
        <Text className="text-foreground font-sans text-[15px] leading-[21px]">
          {explain}
        </Text>
      ) : null}
    </Animated.View>
  );
}

/** A missed question for the recap: the completed line, or the answer. */
function recapLine(question: QuizQuestion): string {
  const answer = answerText(question);
  return question.kind === "choice" && question.ru.includes(GAP)
    ? question.ru.replace(GAP, answer)
    : answer;
}

export function QuizGame({
  again,
  finish,
  mode,
  questions,
}: {
  mode: PracticeMode;
  questions: QuizQuestion[];
  again: () => void;
  finish: (results: RoundResult[], durationMs: number) => void;
}) {
  const [state, dispatch] = useReducer(quizReducer, questions, (initial) =>
    newQuiz(initial, Date.now())
  );
  const question = state.questions[state.index];
  const finished = state.finishedAt !== null;

  // Once per round: the results are final when it finishes.
  const onFinished = useEffectEvent(() =>
    finish(state.results, (state.finishedAt ?? 0) - state.startedAt)
  );
  useEffect(() => {
    if (finished) {
      onFinished();
    }
  }, [finished]);

  const total = state.questions.length;
  if (finished || !question) {
    return (
      <PracticeFrame done={total} total={total}>
        <Finished
          again={again}
          line={`${quizScore(state)} of ${total} right.`}
          recap={quizMisses(state).map((miss, index) => ({
            en: miss.en,
            key: `${miss.wordId}-${index}`,
            ru: recapLine(miss),
            slug: miss.slug,
          }))}
          title={quizScore(state) === total ? "A clean sweep." : "Round done."}
        />
      </PracticeFrame>
    );
  }

  const pick = (index: number) => {
    if (question.kind === "stress" && !question.vowels.includes(index)) {
      return;
    }
    void Haptics.notificationAsync(
      isRight(question, index)
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Warning
    );
    dispatch({ at: Date.now(), index, type: "pick" });
  };

  return (
    <PracticeFrame
      corner={`${state.index + 1} of ${total}`}
      done={state.index + (state.picked === null ? 0 : 1)}
      total={total}
    >
      <ScrollView
        contentContainerClassName="gap-6 pb-4"
        showsVerticalScrollIndicator={false}
      >
        <ModeHeading mode={mode} />
        <Animated.View
          className="gap-6"
          entering={FadeIn.duration(200)}
          key={state.index}
        >
          {question.kind === "choice" ? (
            <ChoiceView picked={state.picked} pick={pick} question={question} />
          ) : (
            <StressView picked={state.picked} pick={pick} question={question} />
          )}
          {state.picked === null ? null : (
            <Feedback picked={state.picked} question={question} />
          )}
        </Animated.View>
      </ScrollView>
      <BigButton
        isDisabled={state.picked === null}
        label={state.index + 1 === total ? "Finish" : "Continue"}
        onPress={() => dispatch({ at: Date.now(), type: "next" })}
      />
    </PracticeFrame>
  );
}
