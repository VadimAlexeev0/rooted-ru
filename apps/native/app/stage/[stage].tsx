import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Skeleton } from "heroui-native";
import { Text, View } from "react-native";

import { STAGE_LABELS } from "@/components/stage-dot";
import { StageGlyph } from "@/components/stage-glyph";
import { Stressed } from "@/components/stressed";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Screen } from "@/components/ui/screen";
import { orpc } from "@/utils/orpc";

const STAGES = ["learning", "growing", "solid", "rooted"] as const;
type StudiedStage = (typeof STAGES)[number];

const DUE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

const dueLabel = (due: Date) =>
  due.getTime() <= Date.now() ? "Due now" : DUE.format(due);

const ABOUT: Record<StudiedStage, string> = {
  growing: "Recalled a few times; the gaps between reviews are widening.",
  learning: "New or recently forgotten. These come back within days.",
  rooted: "Held for months. They come back rarely, to stay put.",
  solid: "Reliable for weeks at a time.",
};

/** The words in one stage, soonest due first. */
export default function StageWords() {
  const params = useLocalSearchParams<{ stage: string }>();
  const stage = STAGES.includes(params.stage as StudiedStage)
    ? (params.stage as StudiedStage)
    : "learning";
  const { data } = useQuery(
    orpc.progress.stage.queryOptions({ input: { stage } })
  );

  return (
    <Screen
      back
      eyebrow={data ? `${data.total} words` : " "}
      title={STAGE_LABELS[stage]}
    >
      <View className="-mt-2 flex-row items-center gap-2.5">
        <StageGlyph size={16} stage={stage} />
        <Text className="text-muted-foreground flex-1 font-sans text-[15px] leading-[21px]">
          {ABOUT[stage]}
        </Text>
      </View>
      {data ? null : <Skeleton className="h-64 w-full rounded-[16px]" />}
      {data && data.items.length === 0 ? (
        <Text className="text-muted-foreground font-sans text-[15px]">
          No words here yet.
        </Text>
      ) : null}
      {data && data.items.length > 0 ? (
        <ListGroup>
          {data.items.map((word) => (
            <ListRow
              key={word.slug}
              label={
                <View className="flex-row items-baseline gap-3">
                  <Stressed
                    className="font-headword text-[20px] leading-[29px]"
                    text={word.lemma}
                  />
                  <Text
                    className="text-muted-foreground flex-1 font-sans text-[15px]"
                    numberOfLines={1}
                  >
                    {word.gloss}
                  </Text>
                </View>
              }
              onPress={() =>
                router.push({
                  params: { slug: word.slug },
                  pathname: "/words/[slug]",
                })
              }
              value={
                <Text className="text-muted-foreground font-sans text-[14px]">
                  {dueLabel(word.due)}
                </Text>
              }
            />
          ))}
        </ListGroup>
      ) : null}
    </Screen>
  );
}
