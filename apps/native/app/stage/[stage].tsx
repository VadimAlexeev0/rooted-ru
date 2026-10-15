import { useQuery } from "@tanstack/react-query";
import { Link, Stack, useLocalSearchParams } from "expo-router";
import { Skeleton } from "heroui-native";
import { Pressable, Text, View } from "react-native";

import { Container } from "@/components/container";
import { STAGE_LABELS } from "@/components/stage-dot";
import { Stressed } from "@/components/stressed";
import { orpc } from "@/utils/orpc";

const STAGES = ["learning", "growing", "solid", "rooted"] as const;
type StudiedStage = (typeof STAGES)[number];

const DUE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

const dueLabel = (due: Date) =>
  due.getTime() <= Date.now() ? "Due now" : `Due ${DUE.format(due)}`;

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
    <Container>
      <Stack.Screen
        options={{
          title: data
            ? `${STAGE_LABELS[stage]} · ${data.total}`
            : STAGE_LABELS[stage],
        }}
      />
      <View className="px-4 pt-2 pb-10">
        {data ? null : <Skeleton className="h-64 w-full rounded-lg" />}
        {data && data.items.length === 0 ? (
          <Text className="text-muted-foreground font-sans">
            No words here yet.
          </Text>
        ) : null}
        {data && data.items.length > 0 ? (
          <View className="bg-card border-border rounded-lg border">
            {data.items.map((word, index) => (
              <Link
                asChild
                href={{
                  params: { slug: word.slug },
                  pathname: "/words/[slug]",
                }}
                key={word.slug}
              >
                <Pressable
                  className={`flex-row items-baseline gap-3 px-4 py-3 active:opacity-60 ${index > 0 ? "border-border border-t" : ""}`}
                >
                  <Stressed
                    className="font-headword text-lg leading-[27px]"
                    text={word.lemma}
                  />
                  <Text
                    className="text-muted-foreground flex-1 font-sans text-sm"
                    numberOfLines={1}
                  >
                    {word.gloss}
                  </Text>
                  <Text className="text-muted-foreground font-sans text-xs">
                    {dueLabel(word.due)}
                  </Text>
                </Pressable>
              </Link>
            ))}
          </View>
        ) : null}
      </View>
    </Container>
  );
}
