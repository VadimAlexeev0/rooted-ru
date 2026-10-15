import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "expo-router";
import { cn, PressableFeedback } from "heroui-native";
import { Check, ChevronRight, Plus } from "lucide-react-native";
import { Text, View } from "react-native";
import { useCSSVariable } from "uniwind";

import { orpc } from "@/utils/orpc";

import type { Stage } from "./stage-dot";
import { StageDot } from "./stage-dot";
import { Stressed } from "./stressed";

export interface MarkedWord {
  id: number;
  slug: string;
  lemma: string;
  gloss: string | null;
  stage: Stage;
  queued: boolean;
}

/** Queue a new word to study next, from any word list (§7.6). */
function QueueAction({ word }: { word: MarkedWord }) {
  const queryClient = useQueryClient();
  const [primary, muted] = useCSSVariable(["--accent", "--muted"]);
  const queue = useMutation(
    orpc.study.queue.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(),
    })
  );
  if (word.stage !== "new") {
    return <StageDot stage={word.stage} />;
  }
  if (word.queued || queue.isSuccess) {
    return (
      <View className="h-8 flex-row items-center gap-1 px-1">
        <Check color={String(muted)} size={15} strokeWidth={2} />
        <Text className="text-muted-foreground font-sans-medium text-[13px]">
          Queued
        </Text>
      </View>
    );
  }
  return (
    <PressableFeedback
      accessibilityLabel={`Study ${word.lemma.replaceAll("́", "")} next`}
      accessibilityRole="button"
      className="bg-primary/10 h-8 flex-row items-center gap-1 rounded-full px-3"
      hitSlop={8}
      isDisabled={queue.isPending}
      onPress={() => queue.mutate({ wordId: word.id })}
    >
      <Plus color={String(primary)} size={15} strokeWidth={2.25} />
      <Text className="text-primary font-sans-semibold text-[13px]">Study</Text>
    </PressableFeedback>
  );
}

/** A word in a list: headword and gloss, then its stage or a Study button. */
export function WordRow({ first, word }: { word: MarkedWord; first: boolean }) {
  const muted = useCSSVariable("--muted");
  return (
    <View
      className={cn(
        "min-h-[60px] flex-row items-center gap-3 pr-3",
        !first && "border-border border-t"
      )}
    >
      <Link
        asChild
        href={{ params: { slug: word.slug }, pathname: "/words/[slug]" }}
      >
        <PressableFeedback className="min-w-0 flex-1 gap-0.5 py-3 pl-4">
          <Stressed
            className="font-headword text-xl leading-[30px]"
            text={word.lemma}
          />
          {word.gloss ? (
            <Text
              className="text-muted-foreground font-sans text-[14px]"
              numberOfLines={1}
            >
              {word.gloss}
            </Text>
          ) : null}
        </PressableFeedback>
      </Link>
      {"stage" in word && word.stage ? (
        <QueueAction word={word} />
      ) : (
        <ChevronRight color={String(muted)} size={18} />
      )}
    </View>
  );
}

export function WordList({ words }: { words: readonly MarkedWord[] }) {
  return (
    <View className="bg-card border-border overflow-hidden rounded-[16px] border">
      {words.map((word, index) => (
        <WordRow first={index === 0} key={word.id} word={word} />
      ))}
    </View>
  );
}
