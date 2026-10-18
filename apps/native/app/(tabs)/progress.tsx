import { cannotLoad } from "@rooted-ru/client/online";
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

import { LoadNotice } from "@/components/load-notice";
import {
  ForecastBars,
  RecallChart,
  StageBar,
  StreakCalendar,
} from "@/components/progress/charts";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { Screen } from "@/components/ui/screen";
import { WordList } from "@/components/word-row";
import { orpc, timeZone } from "@/utils/orpc";

/** A section on the page's ground: a small label, an optional aside. */
function Section({
  aside,
  children,
  title,
}: {
  title: string;
  aside?: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-3">
      <View className="flex-row items-baseline justify-between gap-3">
        <Text
          accessibilityRole="header"
          className="text-muted-foreground font-sans-semibold text-[13px]"
        >
          {title}
        </Text>
        {aside ? (
          <Text className="text-muted-foreground font-sans text-[13px]">
            {aside}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** Words the learner took out of rounds; each opens to Resume. */
function PausedWords() {
  const { data } = useQuery(orpc.study.paused.queryOptions());
  if (!data?.length) {
    return null;
  }
  return (
    <Section aside={String(data.length)} title="Out of rounds">
      <WordList words={data} />
    </Section>
  );
}

/** Before the first round there is nothing honest to chart. */
function NothingYet() {
  return (
    <View className="items-start gap-4 pt-4">
      <View className="bg-primary/12 size-12 items-center justify-center rounded-full">
        <Icon colorClassName="accent-primary" icon={Sprout} size={24} />
      </View>
      <View className="gap-1.5">
        <Text className="text-foreground font-headword-semibold text-[28px] leading-[39px]">
          Progress starts with a round
        </Text>
        <Text className="text-muted-foreground font-sans text-[17px] leading-[24px]">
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

/** Honest progress from the memory model (spec §7.7, deck redesign). */
export default function Progress() {
  const query = useQuery(
    orpc.progress.get.queryOptions({ input: { timeZone: timeZone() } })
  );
  const { data } = query;

  if (cannotLoad(query)) {
    return (
      <Screen inTabs title="Progress">
        <LoadNotice query={query} />
      </Screen>
    );
  }
  if (!data) {
    return (
      <Screen inTabs title="Progress">
        <Skeleton className="h-40 w-full rounded-[16px]" />
        <Skeleton className="h-20 w-full rounded-[16px]" />
      </Screen>
    );
  }

  if (data.studiedWords === 0) {
    return (
      <Screen inTabs title="Progress">
        <NothingYet />
      </Screen>
    );
  }

  return (
    <Screen
      className="gap-8"
      inTabs
      refreshControl={
        <RefreshControl
          onRefresh={async () => {
            await query.refetch();
          }}
          refreshing={query.isRefetching}
        />
      }
      title="Progress"
    >
      <Section title="Recall today">
        <View className="-mt-3 flex-row items-center gap-3">
          <Text className="text-foreground font-headword-semibold text-[64px] leading-[84px] tracking-[-1.2px]">
            {data.recallToday}
          </Text>
          <Text className="text-muted-foreground shrink font-sans text-[17px] leading-[22px]">
            words you’d likely recall, of {data.studiedWords} studied
          </Text>
        </View>
        {studiedDays(data.recallHistory) >= 3 ? (
          <RecallChart history={recentHistory(data.recallHistory)} />
        ) : (
          <Text className="text-muted-foreground font-sans text-[15px] leading-[21px]">
            The line fills in over your next few days of study.
          </Text>
        )}
      </Section>

      <Section title="Stages">
        <StageBar stages={data.stages} />
      </Section>

      <Section
        aside={data.streak > 0 ? `${data.streak}-day streak` : undefined}
        title="Last 16 weeks"
      >
        <StreakCalendar calendar={data.calendar} />
      </Section>

      <Section title="Due this week">
        <ForecastBars forecast={data.forecast} />
      </Section>

      <Section title="Level">
        {data.level ? (
          <View className="gap-1">
            <Text className="text-foreground font-headword text-[22px] leading-[31px]">
              You know roughly the top {roughRank(data.level.frontier)} words.
            </Text>
            <Text className="text-muted-foreground font-sans text-[15px] leading-[21px]">
              Measured from how you answer new words, weighted by how common
              they are. New words come from just beyond this point.
            </Text>
          </View>
        ) : (
          <Text className="text-muted-foreground font-sans text-[15px] leading-[21px]">
            Your level shows up after a round or two of new words.
          </Text>
        )}
      </Section>
      <PausedWords />
    </Screen>
  );
}
