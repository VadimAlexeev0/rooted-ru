import { cannotLoad } from "@rooted-ru/client/online";
import { dueLabel } from "@rooted-ru/client/progress/due";
import { useInfiniteQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Skeleton } from "heroui-native";
import { Text, View } from "react-native";

import { LoadNotice } from "@/components/load-notice";
import { STAGE_LABELS } from "@/components/stage-dot";
import { StageGlyph } from "@/components/stage-glyph";
import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Screen } from "@/components/ui/screen";
import { orpc, timeZone } from "@/utils/orpc";

const STAGES = ["learning", "growing", "solid", "rooted"] as const;
type StudiedStage = (typeof STAGES)[number];

/** When the word comes back, from the learner's clock and zone. */
const dueWhen = (due: Date) => dueLabel(due, new Date(), timeZone());

const ABOUT: Record<StudiedStage, string> = {
  growing: "Recalled a few times; the gaps between reviews are widening.",
  learning: "New or recently forgotten. These come back within days.",
  rooted: "Held for months. They come back rarely, to stay put.",
  solid: "Reliable for weeks at a time.",
};

const PAGE_SIZE = 50;

/** The words in one stage, soonest due first. */
export default function StageWords() {
  const params = useLocalSearchParams<{ stage: string }>();
  const stage = STAGES.includes(params.stage as StudiedStage)
    ? (params.stage as StudiedStage)
    : "learning";
  const pages = useInfiniteQuery(
    orpc.progress.stage.infiniteOptions({
      getNextPageParam: (last, all) =>
        all.length * PAGE_SIZE < last.total ? all.length : undefined,
      initialPageParam: 0,
      input: (page: number) => ({ page, pageSize: PAGE_SIZE, stage }),
    })
  );
  const showMore = async () => {
    try {
      await pages.fetchNextPage();
    } catch {
      // The list keeps what it has; the button stays to try again.
    }
  };
  const first = pages.data?.pages[0];
  const data = first
    ? {
        items: pages.data?.pages.flatMap((page) => page.items) ?? [],
        total: first.total,
      }
    : undefined;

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
      {cannotLoad(pages) ? <LoadNotice compact query={pages} /> : null}
      {data || cannotLoad(pages) ? null : (
        <Skeleton className="h-64 w-full rounded-[16px]" />
      )}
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
                  {dueWhen(word.due)}
                </Text>
              }
            />
          ))}
        </ListGroup>
      ) : null}
      {pages.hasNextPage ? (
        <BigButton
          isLoading={pages.isFetchingNextPage}
          label="Show more"
          onPress={showMore}
          variant="secondary"
        />
      ) : null}
    </Screen>
  );
}
