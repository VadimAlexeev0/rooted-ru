import { useQuery } from "@tanstack/react-query";
import { Link, router } from "expo-router";
import { Button, Skeleton } from "heroui-native";
import { Settings } from "lucide-react-native";
import { useEffect } from "react";
import { Pressable, RefreshControl, Text, View } from "react-native";
import { useCSSVariable } from "uniwind";

import { Container } from "@/components/container";
import { StreakDots } from "@/components/streak-dots";
import { Stressed } from "@/components/stressed";
import { authClient } from "@/lib/auth-client";
import { newSessionId } from "@/lib/session-id";
import { orpc, timeZone } from "@/utils/orpc";

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  weekday: "long",
});

function mixLine(next: {
  reviews: number;
  learning: number;
  newWords: number;
  estimatedMinutes: number;
}) {
  const parts: string[] = [];
  const reviews = next.reviews + next.learning;
  if (reviews > 0) {
    parts.push(`${reviews} ${reviews === 1 ? "review" : "reviews"}`);
  }
  if (next.newWords > 0) {
    parts.push(`${next.newWords} new`);
  }
  parts.push(`about ${next.estimatedMinutes} min`);
  return parts.join(" · ");
}

function roundHeading(firstDay: boolean, goalMet: boolean) {
  if (firstDay) {
    return "Your first round is ready";
  }
  return goalMet ? "Goal met for today" : "Today's round";
}

const study = (id: string) =>
  router.push({ params: { id }, pathname: "/study" });

/** Guests save their progress; everyone reaches settings (§3: top right). */
function HeaderActions() {
  const { data: session } = authClient.useSession();
  const muted = useCSSVariable("--muted");
  return (
    <View className="flex-row items-center gap-4">
      {session?.user.isAnonymous ? (
        <Link
          className="text-primary font-sans-medium text-sm"
          href={{ params: { mode: "signup" }, pathname: "/login" }}
        >
          Save your progress
        </Link>
      ) : null}
      <Link asChild href="/settings">
        <Pressable
          accessibilityLabel="Settings"
          accessibilityRole="button"
          hitSlop={10}
        >
          <Settings color={String(muted)} size={22} />
        </Pressable>
      </Link>
    </View>
  );
}

/** Today: one primary action, then recall and words to watch (spec §7.2). */
export default function Today() {
  const today = useQuery(
    orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
  );
  const { data } = today;
  const profile = useQuery(orpc.profile.get.queryOptions());

  // A learner who hasn't studied or answered the onboarding questions yet
  // gets them first (product spec §7.1).
  const needsOnboarding =
    profile.data?.onboarded === false &&
    data?.studiedWords === 0 &&
    !data.activeSession;
  useEffect(() => {
    if (needsOnboarding) {
      router.replace("/onboarding");
    }
  }, [needsOnboarding]);

  if (!data) {
    return (
      <Container className="pt-16">
        <View className="gap-4 px-4">
          <Skeleton className="h-6 w-48 rounded-md" />
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-lg" />
        </View>
      </Container>
    );
  }

  const goalMet = data.goal.done >= data.goal.target;
  const firstDay = data.studiedWords === 0 && !data.activeSession;
  const { activeSession, next } = data;

  return (
    <Container
      className="pt-14"
      scrollViewProps={{
        refreshControl: (
          <RefreshControl
            onRefresh={() => {
              void today.refetch();
            }}
            refreshing={today.isRefetching}
          />
        ),
      }}
    >
      <View className="gap-6 px-4 pb-10">
        <View className="flex-row items-center justify-between">
          <Text className="font-sans-semibold text-foreground text-sm lowercase">
            rooted russian
          </Text>
          <HeaderActions />
        </View>

        <View className="flex-row flex-wrap items-end justify-between gap-4">
          <View>
            <Text className="text-muted-foreground font-sans text-sm">
              {DATE.format(new Date(`${data.date}T00:00:00Z`))}
            </Text>
            <Text
              accessibilityRole="header"
              className="font-sans-semibold text-foreground text-[22px] leading-7"
            >
              {data.streak > 0 ? `${data.streak}-day streak` : "Today"}
            </Text>
          </View>
          <StreakDots week={data.week} />
        </View>

        <View className="bg-card border-border gap-4 rounded-xl border p-6">
          {activeSession ? (
            <>
              <Text className="font-sans-semibold text-foreground text-lg">
                Your round is waiting
              </Text>
              <Button onPress={() => study(activeSession.id)} size="lg">
                <Button.Label>
                  Continue ({activeSession.remaining} left)
                </Button.Label>
              </Button>
            </>
          ) : null}
          {!activeSession && next ? (
            <>
              <View className="gap-1">
                <Text className="font-sans-semibold text-foreground text-lg">
                  {roundHeading(firstDay, goalMet)}
                </Text>
                <Text className="text-muted-foreground font-sans">
                  {mixLine(next)}
                </Text>
              </View>
              <Button
                onPress={() => study(newSessionId())}
                size="lg"
                variant={goalMet ? "secondary" : "primary"}
              >
                <Button.Label>
                  {goalMet ? "Another round" : "Start"}
                </Button.Label>
              </Button>
            </>
          ) : null}
          {!activeSession && !next ? (
            <Text className="text-muted-foreground font-sans">
              Nothing to study right now. Come back later.
            </Text>
          ) : null}
        </View>

        {data.studiedWords > 0 ? (
          <View className="bg-card border-border gap-1 rounded-lg border p-5">
            <Text className="text-muted-foreground font-sans text-sm">
              Recall today
            </Text>
            <Text className="font-headword-semibold text-foreground text-[40px] leading-[44px]">
              {data.recallToday}
            </Text>
            <Text className="text-muted-foreground font-sans text-sm">
              You’d likely recall {data.recallToday} of the {data.studiedWords}{" "}
              words you’ve studied today.
            </Text>
          </View>
        ) : null}

        {data.wordsToWatch.length > 0 ? (
          <View className="gap-3">
            <Text className="font-sans-medium text-foreground text-sm">
              Words to watch
            </Text>
            <View className="bg-card border-border rounded-lg border">
              {data.wordsToWatch.map((word, index) => (
                <Link
                  asChild
                  href={{
                    params: { slug: word.slug },
                    pathname: "/words/[slug]",
                  }}
                  key={word.slug}
                >
                  <Pressable
                    className={`flex-row items-baseline justify-between gap-4 px-4 py-3 active:opacity-60 ${index > 0 ? "border-border border-t" : ""}`}
                  >
                    <Stressed
                      className="font-headword text-lg"
                      text={word.lemma}
                    />
                    <Text
                      className="text-muted-foreground shrink font-sans text-sm"
                      numberOfLines={1}
                    >
                      {word.gloss}
                    </Text>
                  </Pressable>
                </Link>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </Container>
  );
}
