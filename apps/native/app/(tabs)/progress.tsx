import {
  recentHistory,
  roughRank,
  studiedDays,
} from "@rooted-ru/client/progress/charts";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Skeleton } from "heroui-native";
import { Sprout } from "lucide-react-native";
import type { ReactNode } from "react";
import { RefreshControl, Text, View } from "react-native";
import { useCSSVariable } from "uniwind";

import { Container } from "@/components/container";
import {
  ForecastBars,
  RecallChart,
  StageBar,
  StreakCalendar,
} from "@/components/progress/charts";
import { BigButton } from "@/components/ui/big-button";
import { ScreenTitle, SectionLabel } from "@/components/ui/screen-title";
import { orpc, timeZone } from "@/utils/orpc";

function Panel({ children, title }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      <SectionLabel>{title}</SectionLabel>
      <View className="bg-card border-border gap-4 rounded-[16px] border p-4">
        {children}
      </View>
    </View>
  );
}

/** Before the first round there is nothing honest to chart. */
function NothingYet() {
  const primary = useCSSVariable("--accent");
  return (
    <View className="bg-card border-border items-center gap-4 rounded-[24px] border px-6 py-10">
      <View className="bg-primary/12 size-14 items-center justify-center rounded-full">
        <Sprout color={String(primary)} size={26} strokeWidth={1.75} />
      </View>
      <View className="items-center gap-1">
        <Text className="font-sans-semibold text-foreground text-center text-xl">
          Progress starts with a round
        </Text>
        <Text className="text-muted-foreground text-center font-sans text-[15px] leading-[21px]">
          After your first round you’ll see how many words you’d recall, how
          they grow from Learning to Rooted, and what’s due next.
        </Text>
      </View>
      <BigButton
        className="self-stretch"
        label="Go to Today"
        onPress={() => router.navigate("/today")}
      />
    </View>
  );
}

/** Honest progress from the memory model (product spec §7.7). */
export default function Progress() {
  const query = useQuery(
    orpc.progress.get.queryOptions({ input: { timeZone: timeZone() } })
  );
  const { data } = query;

  if (!data) {
    return (
      <Container safeTop>
        <View className="gap-4 px-5">
          <Skeleton className="h-10 w-40 rounded-md" />
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </View>
      </Container>
    );
  }

  return (
    <Container
      safeTop
      scrollViewProps={{
        refreshControl: (
          <RefreshControl
            onRefresh={() => {
              void query.refetch();
            }}
            refreshing={query.isRefetching}
          />
        ),
      }}
    >
      <View className="gap-6 px-5 pb-10">
        <ScreenTitle title="Progress" />

        {data.studiedWords === 0 ? <NothingYet /> : null}
        {data.studiedWords === 0 ? null : (
          <>
            <View className="bg-card border-border gap-4 rounded-[24px] border p-5">
              <View className="gap-1">
                <Text className="text-muted-foreground font-sans text-sm">
                  Recall today
                </Text>
                <Text className="font-headword-semibold text-foreground text-[52px] leading-[78px]">
                  {data.recallToday}
                </Text>
                <Text className="text-muted-foreground font-sans text-sm">
                  Of the {data.studiedWords} words you’ve studied, you’d likely
                  recall {data.recallToday} today.
                </Text>
              </View>
              {studiedDays(data.recallHistory) >= 3 ? (
                <RecallChart history={recentHistory(data.recallHistory)} />
              ) : (
                <Text className="text-muted-foreground font-sans text-[13px]">
                  The line fills in over your next few days of study.
                </Text>
              )}
            </View>

            <Panel title="Stages">
              <StageBar stages={data.stages} />
            </Panel>

            <Panel
              title={data.streak > 0 ? `${data.streak}-day streak` : "Streak"}
            >
              <StreakCalendar calendar={data.calendar} />
            </Panel>

            <Panel title="Due this week">
              <ForecastBars forecast={data.forecast} />
            </Panel>

            <Panel title="Level">
              {data.level ? (
                <View className="gap-1">
                  <Text className="font-headword text-foreground text-xl leading-[30px]">
                    You know roughly the top {roughRank(data.level.frontier)}{" "}
                    words.
                  </Text>
                  <Text className="text-muted-foreground font-sans text-sm">
                    Measured from how you answer new words, weighted by how
                    common they are. New words come from just beyond this point.
                  </Text>
                </View>
              ) : (
                <Text className="text-muted-foreground font-sans text-sm">
                  Your level shows up after a round or two of new words.
                </Text>
              )}
            </Panel>
          </>
        )}
      </View>
    </Container>
  );
}
