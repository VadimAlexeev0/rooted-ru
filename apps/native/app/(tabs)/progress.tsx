import { roughRank } from "@rooted-ru/client/progress/charts";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "heroui-native";
import type { ReactNode } from "react";
import { RefreshControl, Text, View } from "react-native";

import { Container } from "@/components/container";
import {
  ForecastBars,
  RecallChart,
  StageBar,
  StreakCalendar,
} from "@/components/progress/charts";
import { orpc, timeZone } from "@/utils/orpc";

function Panel({ children, title }: { title: string; children: ReactNode }) {
  return (
    <View className="bg-card border-border gap-4 rounded-lg border p-5">
      <Text
        accessibilityRole="header"
        className="text-foreground font-sans-medium text-sm"
      >
        {title}
      </Text>
      {children}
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
      <Container className="pt-16">
        <View className="gap-4 px-4">
          <Skeleton className="h-8 w-40 rounded-md" />
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </View>
      </Container>
    );
  }

  return (
    <Container
      className="pt-14"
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
      <View className="gap-6 px-4 pb-10">
        <Text
          accessibilityRole="header"
          className="font-sans-semibold text-foreground text-[22px] leading-7"
        >
          Progress
        </Text>

        <View className="bg-card border-border gap-4 rounded-xl border p-6">
          <View className="gap-1">
            <Text className="text-muted-foreground font-sans text-sm">
              Recall today
            </Text>
            <Text className="font-headword-semibold text-foreground text-[52px] leading-[58px]">
              {data.recallToday}
            </Text>
            <Text className="text-muted-foreground font-sans text-sm">
              Of the {data.studiedWords} words you’ve studied, you’d likely
              recall {data.recallToday} today.
            </Text>
          </View>
          <RecallChart history={data.recallHistory} />
        </View>

        <Panel title="Stages">
          <StageBar stages={data.stages} />
        </Panel>

        <Panel title={data.streak > 0 ? `${data.streak}-day streak` : "Streak"}>
          <StreakCalendar calendar={data.calendar} />
        </Panel>

        <Panel title="Due this week">
          <ForecastBars forecast={data.forecast} />
        </Panel>

        <Panel title="Level">
          {data.level ? (
            <View className="gap-1">
              <Text className="font-headword text-foreground text-2xl">
                You know roughly the top {roughRank(data.level.frontier)} words.
              </Text>
              <Text className="text-muted-foreground font-sans text-sm">
                Measured from how you answer new words, weighted by how common
                they are. New words come from just beyond this point.
              </Text>
            </View>
          ) : (
            <Text className="text-muted-foreground font-sans text-sm">
              Your level shows up after a round or two of new words.
            </Text>
          )}
        </Panel>
      </View>
    </Container>
  );
}
