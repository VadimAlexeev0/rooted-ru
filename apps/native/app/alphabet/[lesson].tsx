import { useAlphabetDrill } from "@rooted-ru/client/practice/use-alphabet-drill";
import { ALPHABET } from "@rooted-ru/content";
import type { DrillQuestion, HearQuestion } from "@rooted-ru/content";
import { router, useLocalSearchParams } from "expo-router";
import { cn, PressableFeedback } from "heroui-native";
import { ArrowRight, Check, RotateCcw, Volume2, X } from "lucide-react-native";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useSpeak } from "@/components/speak-button";
import { Stressed } from "@/components/stressed";
import { ChoiceList } from "@/components/study/choice-list";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/icon-button";
import { analytics } from "@/lib/analytics";
import { useAccentGlow } from "@/lib/glow";
import { haptic } from "@/lib/haptics";
import { startRound } from "@/lib/round";
import { canSpeakRussian } from "@/lib/speech";
import { client } from "@/utils/orpc";

/** Whether this phone can speak Russian; null while finding out. */
function useVoice() {
  const [voice, setVoice] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const check = async () => {
      const ok = await canSpeakRussian();
      if (live) {
        setVoice(ok);
      }
    };
    void check();
    return () => {
      live = false;
    };
  }, []);
  return voice;
}

function LetterTiles({
  onPick,
  picked,
  question,
}: {
  question: HearQuestion;
  picked: number | null;
  onPick: (index: number) => void;
}) {
  const answered = picked !== null;
  return (
    <View className="flex-row flex-wrap justify-between gap-y-2.5">
      {question.options.map((option, index) => {
        const isRight = answered && index === question.answer;
        const isWrongPick =
          answered && index === picked && index !== question.answer;
        let state = "";
        if (isRight) {
          state = ", correct";
        } else if (isWrongPick) {
          state = ", your pick";
        }
        return (
          <Pressable
            accessibilityLabel={`${option}${state}`}
            accessibilityRole="button"
            accessibilityState={{ disabled: answered }}
            className={cn(
              "bg-card h-24 w-[48.5%] items-center justify-center rounded-[16px] border-2 border-transparent active:scale-[0.98]",
              isRight && "border-primary bg-primary/8",
              isWrongPick && "border-forgot bg-forgot/8",
              answered && !isRight && !isWrongPick && "opacity-50"
            )}
            disabled={answered}
            key={option}
            onPress={() => onPick(index)}
          >
            <Text className="font-headword text-foreground text-[38px] leading-[48px]">
              {option}
            </Text>
            {isRight ? (
              <View className="absolute top-2.5 right-3">
                <Icon
                  colorClassName="accent-primary"
                  icon={Check}
                  size={20}
                  strokeWidth={2.25}
                />
              </View>
            ) : null}
            {isWrongPick ? (
              <View className="absolute top-2.5 right-3">
                <Icon
                  colorClassName="accent-forgot"
                  icon={X}
                  size={20}
                  strokeWidth={2.25}
                />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Hear the word, pick the letter in it. Without a voice, read it instead. */
function HearFace({
  onPick,
  picked,
  question,
  voice,
}: {
  question: HearQuestion;
  picked: number | null;
  voice: boolean | null;
  onPick: (index: number) => void;
}) {
  const glow = useAccentGlow();
  const { speak, speaking } = useSpeak(question.word.ru);
  const speakRef = useRef(speak);
  useLayoutEffect(() => {
    speakRef.current = speak;
  });
  // Plays the word once, as soon as a voice is known to exist. Each
  // question mounts its own face, so each new word plays.
  useEffect(() => {
    if (voice) {
      void speakRef.current();
    }
  }, [voice]);

  const answered = picked !== null;
  const showWord = answered || voice === false;
  return (
    <View className="flex-1 justify-between gap-4">
      <View className="flex-1 items-center justify-center gap-3">
        {showWord ? (
          <View className="items-center gap-1">
            <Stressed
              className="font-headword text-foreground text-[52px] leading-[68px]"
              text={question.word.ru}
            />
            {answered ? (
              <Text className="text-muted-foreground font-sans text-[17px]">
                {question.word.en}
              </Text>
            ) : null}
          </View>
        ) : null}
        {voice ? (
          <PressableFeedback
            accessibilityLabel={speaking ? "Playing" : "Play the word"}
            accessibilityRole="button"
            className={cn(
              "items-center justify-center rounded-full",
              showWord ? "size-11" : "bg-primary size-28"
            )}
            onPress={() => speak()}
            style={showWord ? undefined : { boxShadow: glow }}
          >
            <Icon
              colorClassName={
                showWord ? "accent-primary" : "accent-primary-foreground"
              }
              icon={Volume2}
              size={showWord ? 24 : 44}
              strokeWidth={1.75}
            />
          </PressableFeedback>
        ) : null}
      </View>
      <View className="gap-3">
        <Text className="text-muted-foreground text-center font-sans text-[15px]">
          {voice === false
            ? "Which of these letters is in this word?"
            : "Which of these letters is in the word you hear?"}
        </Text>
        <LetterTiles onPick={onPick} picked={picked} question={question} />
      </View>
    </View>
  );
}

function ReadFace({
  onPick,
  picked,
  question,
}: {
  question: Extract<DrillQuestion, { kind: "read" }>;
  picked: number | null;
  onPick: (index: number) => void;
}) {
  return (
    <View className="flex-1 justify-between gap-4">
      <View className="flex-1 items-center justify-center gap-2">
        <Text className="text-muted-foreground font-sans-semibold text-sm">
          Now read
        </Text>
        <Stressed
          className="font-headword text-foreground text-[52px] leading-[68px]"
          text={question.word.ru}
        />
      </View>
      <View className="gap-3">
        <Text className="text-muted-foreground text-center font-sans text-[15px]">
          What does it mean?
        </Text>
        <ChoiceList
          correctOption={picked === null ? null : question.answer}
          disabled={false}
          onPick={onPick}
          options={question.options.map((gloss) => ({ gloss }))}
          picked={picked}
        />
      </View>
    </View>
  );
}

function Finished({
  again,
  first,
  index,
  score,
  total,
}: {
  index: number;
  score: number;
  total: number;
  /** The onboarding path, which ends in a first round. */
  first: boolean;
  again: () => void;
}) {
  const next = ALPHABET[index + 1];
  return (
    <View className="flex-1 justify-between gap-8">
      <Animated.View
        className="flex-1 items-center justify-center gap-4"
        entering={ZoomIn.duration(320)}
      >
        <View className="bg-primary/12 size-16 items-center justify-center rounded-full">
          <Icon
            colorClassName="accent-primary"
            icon={Check}
            size={30}
            strokeWidth={2}
          />
        </View>
        <Text className="font-headword-semibold text-foreground text-center text-[36px] leading-[48px]">
          {ALPHABET[index]?.title} done.
        </Text>
        <Text className="text-muted-foreground text-center font-sans text-[17px] leading-[24px]">
          {score} of {total} right.
          {score < total ? " Another go makes them stick." : ""}
        </Text>
      </Animated.View>
      <View className="gap-3">
        {next ? (
          <BigButton
            icon={ArrowRight}
            label={`Next: ${next.title}`}
            onPress={() => router.setParams({ lesson: String(index + 2) })}
          />
        ) : (
          <BigButton
            label={
              first
                ? "All 33 letters. Start my first round"
                : "All 33 letters. Done"
            }
            onPress={() =>
              first ? startRound({ replace: true }) : router.back()
            }
          />
        )}
        <BigButton
          icon={RotateCcw}
          label="Try again"
          onPress={again}
          variant="secondary"
        />
      </View>
    </View>
  );
}

/** One alphabet lesson's listen-and-pick drill (product spec §7.1.1). */
export default function AlphabetDrill() {
  const insets = useSafeAreaInsets();
  const { first, lesson } = useLocalSearchParams<{
    lesson: string;
    first?: string;
  }>();
  const parsed = Number(lesson) - 1;
  const index = Number.isInteger(parsed) && ALPHABET[parsed] ? parsed : 0;
  const voice = useVoice();
  const { advance, again, done, pick, question, score, state } =
    useAlphabetDrill({
      client,
      lesson: index,
      onFinished: (finished) => {
        haptic.success();
        analytics.track("alphabet_lesson_finished", {
          correct: finished.results.filter((r) => r.correct).length,
          lesson: index + 1,
          questions: finished.questions.length,
        });
      },
    });
  const { picked } = state;

  const onPick = (option: number) => {
    if (option === question?.answer) {
      haptic.tap();
    } else {
      haptic.warning();
    }
    pick(option);
  };

  const right = question && picked !== null && picked === question.answer;
  return (
    <View
      className="bg-background flex-1"
      style={{ paddingBottom: insets.bottom + 12, paddingTop: insets.top + 4 }}
    >
      <View className="h-12 flex-row items-center gap-3 px-3">
        <IconButton
          icon={X}
          label="Close"
          onPress={() => router.back()}
          size={16}
        />
        <View
          accessibilityLabel={`Question ${Math.min(state.index + 1, state.questions.length)} of ${state.questions.length}`}
          className="flex-1 flex-row gap-1"
        >
          {state.questions.map((q, i) => (
            <View
              className={cn(
                "h-1.5 flex-1 rounded-full",
                i < state.index || (i === state.index && picked !== null)
                  ? "bg-primary"
                  : "bg-foreground/8"
              )}
              key={`${q.kind}-${q.word.ru}`}
            />
          ))}
        </View>
        <View className="min-w-[52px] items-end pr-2">
          {done ? null : (
            <Text className="text-muted-foreground font-sans text-sm">
              {state.index + 1}/{state.questions.length}
            </Text>
          )}
        </View>
      </View>

      <View className="flex-1 gap-4 px-5 pt-4">
        {done ? (
          <Finished
            again={again}
            first={first === "1"}
            index={index}
            score={score}
            total={state.questions.length}
          />
        ) : null}
        {question?.kind === "hear" ? (
          <HearFace
            key={`${state.index}-${question.word.ru}`}
            onPick={onPick}
            picked={picked}
            question={question}
            voice={voice}
          />
        ) : null}
        {question?.kind === "read" ? (
          <ReadFace onPick={onPick} picked={picked} question={question} />
        ) : null}
        {question && picked !== null ? (
          <View className="gap-2">
            <Text
              accessibilityLiveRegion="polite"
              className={cn(
                "font-sans-medium text-center text-[15px]",
                right ? "text-primary" : "text-forgot"
              )}
            >
              {right ? "Right." : `It’s ${question.options[question.answer]}.`}
            </Text>
            <BigButton label="Continue" onPress={advance} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
