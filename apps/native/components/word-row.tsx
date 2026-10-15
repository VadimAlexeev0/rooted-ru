import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "expo-router";
import { Check, Plus } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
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
      <View className="flex-row items-center gap-1">
        <Check color={String(muted)} size={16} />
        <Text className="text-muted-foreground font-sans text-sm">Queued</Text>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityLabel={`Study ${word.lemma.replaceAll("́", "")} next`}
      accessibilityRole="button"
      className="border-border flex-row items-center gap-1 rounded-[10px] border px-3 py-1.5 active:opacity-60"
      disabled={queue.isPending}
      hitSlop={6}
      onPress={() => queue.mutate({ wordId: word.id })}
    >
      <Plus color={String(primary)} size={16} />
      <Text className="text-primary font-sans-medium text-sm">Study</Text>
    </Pressable>
  );
}

/** A word in a list: headword, gloss, and its stage or a Study button. */
export function WordRow({ first, word }: { word: MarkedWord; first: boolean }) {
  return (
    <View
      className={`flex-row items-center gap-3 px-4 py-2.5 ${first ? "" : "border-border border-t"}`}
    >
      <Link
        asChild
        href={{ params: { slug: word.slug }, pathname: "/words/[slug]" }}
      >
        <Pressable className="min-w-0 flex-1 flex-row items-baseline gap-3 active:opacity-60">
          <Stressed className="font-headword text-lg" text={word.lemma} />
          <Text
            className="text-muted-foreground flex-1 font-sans text-sm"
            numberOfLines={1}
          >
            {word.gloss}
          </Text>
        </Pressable>
      </Link>
      <QueueAction word={word} />
    </View>
  );
}

export function WordList({ words }: { words: readonly MarkedWord[] }) {
  return (
    <View className="bg-card border-border rounded-lg border">
      {words.map((word, index) => (
        <WordRow first={index === 0} key={word.id} word={word} />
      ))}
    </View>
  );
}
