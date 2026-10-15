import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { PressableFeedback } from "heroui-native";
import { Check, Plus } from "lucide-react-native";
import { Text, View } from "react-native";

import { orpc } from "@/utils/orpc";

import type { Stage } from "./stage-dot";
import { StageGlyph } from "./stage-glyph";
import { Stressed } from "./stressed";
import { Icon } from "./ui/icon";
import { ListGroup, ListRow } from "./ui/list";

export interface MarkedWord {
  id: number;
  slug: string;
  lemma: string;
  gloss: string | null;
  stage: Stage;
  queued: boolean;
}

/** A studied word shows its strength; a new one offers "Study" (§7.6). */
function QueueAction({ word }: { word: MarkedWord }) {
  const queryClient = useQueryClient();
  const queue = useMutation(
    orpc.study.queue.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(),
    })
  );
  if (word.stage !== "new") {
    return <StageGlyph stage={word.stage} />;
  }
  if (word.queued || queue.isSuccess) {
    return (
      <View
        accessibilityLabel="In your next round"
        className="h-8 flex-row items-center gap-1"
      >
        <Icon
          colorClassName="accent-muted-foreground"
          icon={Check}
          size={15}
          strokeWidth={2}
        />
        <Text className="text-muted-foreground font-sans-medium text-[13px]">
          Next round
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
      <Icon
        colorClassName="accent-primary"
        icon={Plus}
        size={15}
        strokeWidth={2.25}
      />
      <Text className="text-primary font-sans-semibold text-[13px]">Study</Text>
    </PressableFeedback>
  );
}

/** Words as grouped rows: headword over gloss, then strength or Study. */
export function WordList({
  header,
  words,
}: {
  words: readonly MarkedWord[];
  header?: string;
}) {
  return (
    <ListGroup header={header}>
      {words.map((word) => (
        <ListRow
          accessory={<QueueAction word={word} />}
          key={word.id}
          label={
            <View>
              <Stressed
                className="font-headword text-[20px] leading-[29px]"
                text={word.lemma}
              />
              {word.gloss ? (
                <Text
                  className="text-muted-foreground font-sans text-[14px] leading-[19px]"
                  numberOfLines={1}
                >
                  {word.gloss}
                </Text>
              ) : null}
            </View>
          }
          onPress={() =>
            router.push({
              params: { slug: word.slug },
              pathname: "/words/[slug]",
            })
          }
        />
      ))}
    </ListGroup>
  );
}
