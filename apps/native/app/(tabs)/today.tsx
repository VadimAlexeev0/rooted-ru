import { useQuery } from "@tanstack/react-query";
import { Link, router } from "expo-router";
import { cn, PressableFeedback, Skeleton } from "heroui-native";
import {
  ArrowRight,
  ChevronRight,
  Settings,
  Shuffle,
} from "lucide-react-native";
import { useEffect } from "react";
import { RefreshControl, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useCSSVariable } from "uniwind";

import { Container } from "@/components/container";
import { StreakDots } from "@/components/streak-dots";
import { Stressed } from "@/components/stressed";
import { IconButton } from "@/components/ui/icon-button";
import { ScreenTitle, SectionLabel } from "@/components/ui/screen-title";
import { authClient } from "@/lib/auth-client";
import { newSessionId } from "@/lib/session-id";
import { orpc, timeZone } from "@/utils/orpc";

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  weekday: "long",
});

const ROUND_SHADOW =
  "0 1px 2px rgba(20, 50, 37, 0.18), 0 10px 28px rgba(20, 50, 37, 0.22)";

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
  return goalMet ? "Goal met. One more?" : "Today's round";
}

const study = (id: string) =>
  router.push({ params: { id }, pathname: "/study" });

/** Guests save their progress; everyone reaches settings (§3: top right). */
function HeaderActions() {
  const { data: session } = authClient.useSession();
  return (
    <View className="flex-row items-center gap-2">
      {session?.user.isAnonymous ? (
        <Link asChild href={{ params: { mode: "signup" }, pathname: "/login" }}>
          <PressableFeedback
            accessibilityRole="link"
            className="bg-card border-border h-10 justify-center rounded-full border px-4"
          >
            <Text className="text-primary font-sans-semibold text-sm">
              Save progress
            </Text>
          </PressableFeedback>
        </Link>
      ) : null}
      <Link asChild href="/settings">
        <IconButton icon={Settings} label="Settings" />
      </Link>
    </View>
  );
}

/** The wordmark: "rooted" in the headword serif, "russian" quiet beside it. */
function Wordmark() {
  return (
    <Text accessibilityLabel="Rooted Russian" className="text-foreground">
      <Text className="font-headword-semibold text-[22px] leading-[33px]">
        rooted
      </Text>
      <Text className="text-muted-foreground font-sans text-base">
        {" "}
        russian
      </Text>
    </Text>
  );
}

/**
 * The one primary action on Today: forest ground, the card count in the
 * display serif, and a light button that reads as the next step. Once the
 * goal is met it turns quiet, so the screen stops asking for more.
 */
function RoundCard({
  action,
  count,
  countLabel,
  heading,
  line,
  onPress,
  quiet = false,
}: {
  heading: string;
  count: number;
  countLabel: string;
  line: string;
  action: string;
  onPress: () => void;
  quiet?: boolean;
}) {
  const [heroButton, onPrimary] = useCSSVariable([
    "--hero-button-foreground",
    "--accent-foreground",
  ]);
  const soft = quiet ? "text-muted-foreground" : "text-hero-foreground/75";
  return (
    <View
      className={cn(
        "gap-6 rounded-[24px] p-6",
        quiet ? "bg-card border-border border" : "bg-hero"
      )}
      style={quiet ? undefined : { boxShadow: ROUND_SHADOW }}
    >
      <View className="gap-1">
        <Text className={cn("font-sans-medium text-[15px]", soft)}>
          {heading}
        </Text>
        <Text
          className={cn(
            "font-headword-semibold -my-3 text-[64px] leading-[96px]",
            quiet ? "text-foreground" : "text-hero-foreground"
          )}
        >
          {count}
          <Text className={cn("font-sans text-xl", soft)}> {countLabel}</Text>
        </Text>
        <Text className={cn("font-sans text-[15px]", soft)}>{line}</Text>
      </View>
      <PressableFeedback
        accessibilityRole="button"
        className={cn(
          "h-14 flex-row items-center justify-center gap-2 rounded-[14px]",
          quiet ? "bg-primary" : "bg-hero-button"
        )}
        onPress={onPress}
      >
        <Text
          className={cn(
            "font-sans-semibold text-[17px]",
            quiet ? "text-primary-foreground" : "text-hero-button-foreground"
          )}
        >
          {action}
        </Text>
        <ArrowRight
          color={String(quiet ? onPrimary : heroButton)}
          size={20}
          strokeWidth={2}
        />
      </PressableFeedback>
    </View>
  );
}

/** This week's dots with the streak in words beside them. */
/** Match needs a few studied words to deal a round. */
const PRACTICE_MIN_WORDS = 3;

/**
 * Practice (product spec §7.10) appears once the day's goal is met or
 * nothing is due, so it never competes with the round that schedules.
 */
function PracticeCard() {
  const primary = useCSSVariable("--accent");
  const muted = useCSSVariable("--muted");
  return (
    <Link asChild href="/practice">
      <PressableFeedback className="bg-card border-border flex-row items-center gap-4 rounded-[16px] border p-5">
        <View className="bg-primary/12 size-12 items-center justify-center rounded-full">
          <Shuffle color={String(primary)} size={22} strokeWidth={1.75} />
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="font-sans-semibold text-foreground text-[17px]">
            Practice: Match
          </Text>
          <Text className="text-muted-foreground font-sans text-[14px] leading-[19px]">
            Pair words with their meanings. Doesn’t change your schedule.
          </Text>
        </View>
        <ChevronRight color={String(muted)} size={18} />
      </PressableFeedback>
    </Link>
  );
}

function WeekStrip({
  streak,
  week,
}: {
  streak: number;
  week: { date: string; studied: boolean }[];
}) {
  return (
    <View className="bg-card border-border flex-row items-center justify-between gap-3 rounded-[16px] border px-4 py-3.5">
      <View className="shrink gap-0.5">
        <Text className="font-sans-semibold text-foreground text-[15px]">
          {streak > 0 ? `${streak}-day streak` : "No streak yet"}
        </Text>
        <Text className="text-muted-foreground font-sans text-[13px]">
          {streak > 0 ? "Keep it going today" : "A round a day starts one"}
        </Text>
      </View>
      <StreakDots week={week} />
    </View>
  );
}

function TodaySkeleton() {
  return (
    <Container safeTop>
      <View className="gap-5 px-5">
        <Skeleton className="h-10 w-40 rounded-md" />
        <Skeleton className="h-16 w-full rounded-[16px]" />
        <Skeleton className="h-64 w-full rounded-[24px]" />
        <Skeleton className="h-28 w-full rounded-[16px]" />
      </View>
    </Container>
  );
}

/** Today: one primary action, then recall and words to watch (spec §7.2). */
export default function Today() {
  const today = useQuery(
    orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
  );
  const { data } = today;
  const profile = useQuery(orpc.profile.get.queryOptions());
  const muted = useCSSVariable("--muted");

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
    return <TodaySkeleton />;
  }

  const goalMet = data.goal.done >= data.goal.target;
  const firstDay = data.studiedWords === 0 && !data.activeSession;
  const { activeSession, next } = data;

  return (
    <Container
      safeTop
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
      <Animated.View
        className="gap-5 px-5 pb-10"
        entering={FadeInDown.duration(240)}
      >
        <View className="h-11 flex-row items-center justify-between">
          <Wordmark />
          <HeaderActions />
        </View>

        <ScreenTitle
          eyebrow={DATE.format(new Date(`${data.date}T00:00:00Z`))}
          title="Today"
        />

        <WeekStrip streak={data.streak} week={data.week} />

        {activeSession ? (
          <RoundCard
            action="Continue"
            count={activeSession.remaining}
            countLabel="left"
            heading="Your round is waiting"
            line="Pick up where you stopped. Answers so far are saved."
            onPress={() => study(activeSession.id)}
          />
        ) : null}
        {!activeSession && next ? (
          <RoundCard
            action={goalMet ? "Another round" : "Start"}
            count={next.reviews + next.learning + next.newWords}
            countLabel="words"
            heading={roundHeading(firstDay, goalMet)}
            line={mixLine(next)}
            onPress={() => study(newSessionId())}
            quiet={goalMet}
          />
        ) : null}
        {!activeSession && !next ? (
          <View className="bg-card border-border gap-1 rounded-[24px] border p-6">
            <Text className="font-sans-semibold text-foreground text-lg">
              All done for now
            </Text>
            <Text className="text-muted-foreground font-sans text-[15px]">
              Nothing is due. Words come back as they start to fade.
            </Text>
          </View>
        ) : null}

        {!activeSession &&
        (goalMet || !next) &&
        data.studiedWords >= PRACTICE_MIN_WORDS ? (
          <PracticeCard />
        ) : null}

        {data.studiedWords > 0 ? (
          <Link asChild href="/progress">
            <PressableFeedback className="bg-card border-border flex-row items-center gap-4 rounded-[16px] border p-5">
              <View className="flex-1 gap-1">
                <Text className="text-muted-foreground font-sans-medium text-[13px]">
                  Recall today
                </Text>
                <Text className="text-foreground font-sans text-[15px] leading-[21px]">
                  You’d likely recall{" "}
                  <Text className="font-sans-semibold">
                    {data.recallToday} of {data.studiedWords}
                  </Text>{" "}
                  words you’ve studied.
                </Text>
              </View>
              <Text className="font-headword-semibold text-foreground text-[40px] leading-[60px]">
                {data.recallToday}
              </Text>
              <ChevronRight color={String(muted)} size={18} />
            </PressableFeedback>
          </Link>
        ) : null}

        {data.wordsToWatch.length > 0 ? (
          <View className="gap-2">
            <SectionLabel>Words to watch</SectionLabel>
            <View className="bg-card border-border overflow-hidden rounded-[16px] border">
              {data.wordsToWatch.map((word, index) => (
                <Link
                  asChild
                  href={{
                    params: { slug: word.slug },
                    pathname: "/words/[slug]",
                  }}
                  key={word.slug}
                >
                  <PressableFeedback
                    className={cn(
                      "min-h-14 flex-row items-center gap-3 px-4 py-3",
                      index > 0 && "border-border border-t"
                    )}
                  >
                    <Stressed
                      className="font-headword text-xl leading-[30px]"
                      text={word.lemma}
                    />
                    <Text
                      className="text-muted-foreground flex-1 font-sans text-[15px]"
                      numberOfLines={1}
                    >
                      {word.gloss}
                    </Text>
                    <ChevronRight color={String(muted)} size={18} />
                  </PressableFeedback>
                </Link>
              ))}
            </View>
          </View>
        ) : null}
      </Animated.View>
    </Container>
  );
}
