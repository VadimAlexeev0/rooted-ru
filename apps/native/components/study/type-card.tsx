import type { CardWord } from "@rooted-ru/client/api";
import type { Graded } from "@rooted-ru/client/study/state";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { BigButton } from "@/components/ui/big-button";

import { labelText } from "../word-labels";
import { Headword } from "./word-face";

type Feedback = { typed: string | null; result: Graded } | null;

const VERDICT = {
  exact: { line: "Right.", tone: "text-stage-solid" },
  slip: { line: "Nearly. Here’s the word.", tone: "text-stress" },
  wrong: { line: "Here’s the word.", tone: "text-forgot" },
} as const;

/**
 * The face of a Type card (spec §4.2): the meaning to put into Russian, then
 * the word itself once the answer is graded.
 */
export function TypeFace({
  feedback,
  word,
}: {
  word: CardWord;
  feedback: Feedback;
}) {
  const verdict = feedback?.result.typed
    ? VERDICT[feedback.result.typed]
    : null;
  return (
    <View className="flex-1 justify-center gap-8 py-6">
      <View className="items-center gap-2">
        <Text className="text-muted-foreground text-center font-sans text-[14px]">
          {labelText(word) || "In Russian"}
        </Text>
        <Text
          className={
            (word.senses[0]?.length ?? 0) > 40
              ? "text-foreground font-sans-semibold text-center text-[22px] leading-[30px]"
              : "text-foreground font-sans-semibold text-center text-[28px] leading-[36px]"
          }
        >
          {word.senses[0] ?? "?"}
        </Text>
        {word.senses.length > 1 ? (
          <Text className="text-muted-foreground text-center font-sans text-[15px] leading-[21px]">
            {word.senses.slice(1, 3).join("; ")}
          </Text>
        ) : null}
      </View>
      {feedback && verdict ? (
        <Animated.View
          className="items-center gap-2"
          entering={FadeInDown.duration(220)}
        >
          <Text
            accessibilityLiveRegion="polite"
            className={`font-sans-semibold text-[15px] ${verdict.tone}`}
          >
            {verdict.line}
          </Text>
          <Headword word={word} />
          {feedback.result.typed === "exact" ? null : (
            <Text className="text-muted-foreground font-sans text-[15px]">
              You typed{" "}
              <Text className="text-foreground font-sans-medium">
                {feedback.typed?.trim() || "nothing"}
              </Text>
            </Text>
          )}
        </Animated.View>
      ) : null}
    </View>
  );
}

/** The field and buttons under a Type card, or Continue once graded. */
export function TypeBar({
  busy,
  feedback,
  onAdvance,
  onSubmit,
}: {
  busy: boolean;
  feedback: Feedback;
  onSubmit: (typed: string) => void;
  onAdvance: () => void;
}) {
  const [typed, setTyped] = useState("");
  if (feedback) {
    return <BigButton label="Continue" onPress={onAdvance} />;
  }
  const submit = () => {
    if (typed.trim()) {
      onSubmit(typed);
    }
  };
  return (
    <View className="gap-3">
      <TextInput
        accessibilityHint="Latin letters work too. Stress marks don't matter."
        accessibilityLabel="The Russian word"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        autoFocus
        className="bg-card border-border text-foreground font-headword h-16 rounded-[18px] border px-5 text-center text-[26px]"
        editable={!busy}
        onChangeText={setTyped}
        onSubmitEditing={submit}
        placeholder="по-русски"
        placeholderTextColorClassName="accent-muted-foreground"
        returnKeyType="done"
        spellCheck={false}
        submitBehavior="submit"
        value={typed}
      />
      <View className="flex-row gap-3">
        <BigButton
          className="flex-1"
          isDisabled={busy}
          label="I don’t know"
          onPress={() => onSubmit("")}
          variant="outline"
        />
        <BigButton
          className="flex-1"
          isDisabled={busy || !typed.trim()}
          label="Check"
          onPress={submit}
        />
      </View>
    </View>
  );
}
