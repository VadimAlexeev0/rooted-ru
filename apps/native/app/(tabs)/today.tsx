import { displayName } from "@rooted-ru/client/account/name";
import { offlineRoundLine } from "@rooted-ru/client/offline/copy";
import { offlineToday } from "@rooted-ru/client/offline/round";
import {
  useOfflineData,
  useOfflineSync,
} from "@rooted-ru/client/offline/use-offline";
import { cannotLoad, useOnline } from "@rooted-ru/client/online";
import { useFlushOutbox } from "@rooted-ru/client/study/outbox";
import { backlogLine } from "@rooted-ru/client/study/pause";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, router, useIsFocused, useLocalSearchParams } from "expo-router";
import { PressableFeedback, Skeleton } from "heroui-native";
import {
  ArrowRight,
  ChevronRight,
  CirclePlus,
  Shuffle,
  User,
} from "lucide-react-native";
import { useCallback, useEffect, useRef } from "react";
import { RefreshControl, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";

import { DeckHeader, DeckStack, Headwords } from "@/components/deck/round-deck";
import { LoadNotice, OfflineBanner } from "@/components/load-notice";
import { Sparkline } from "@/components/progress/charts";
import { StageGlyph } from "@/components/stage-glyph";
import { StreakDots } from "@/components/streak-dots";
import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Screen } from "@/components/ui/screen";
import { authClient } from "@/lib/auth-client";
import { offlineRound, offlineStore } from "@/lib/offline";
import { outbox } from "@/lib/outbox";
import { refreshReminder } from "@/lib/reminders";
import { startRound } from "@/lib/round";
import { client, orpc, timeZone } from "@/utils/orpc";

type TodayData = Awaited<ReturnType<typeof client.study.today>>;

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  weekday: "long",
});

/** Match needs a few studied words to deal a round. */
const PRACTICE_MIN_WORDS = 3;

const study = (id: string) =>
  router.push({ params: { id }, pathname: "/study" });

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** The learner's initial, top right; it opens Settings. */
function Avatar() {
  const { data: session } = authClient.useSession();
  const name = session ? displayName(session.user) : null;
  const initial = name?.charAt(0).toUpperCase();
  return (
    <Link asChild href="/settings">
      <PressableFeedback
        accessibilityLabel="Profile and settings"
        accessibilityRole="button"
        className="bg-primary size-[38px] items-center justify-center rounded-full"
      >
        {initial ? (
          <Text className="text-primary-foreground font-sans-semibold text-[16px]">
            {initial}
          </Text>
        ) : (
          <Icon
            colorClassName="accent-primary-foreground"
            icon={User}
            size={18}
          />
        )}
      </PressableFeedback>
    </Link>
  );
}

function rhythmCopy(data: TodayData, goalMet: boolean) {
  const { commitment, streak } = data;
  const studiedToday = data.week.at(-1)?.studied === true;
  if (commitment) {
    return {
      hint: studiedToday
        ? `${plural(commitment.studiedDays, "day")} kept of your pledge`
        : "Today’s round keeps your pledge",
      title: `Day ${commitment.day} of ${commitment.days}`,
    };
  }
  if (streak > 0) {
    const left = data.goal.target - data.goal.done;
    let hint = "One round today keeps it";
    if (goalMet) {
      hint = "Today is in. See you tomorrow";
    } else if (studiedToday) {
      hint = `Today is in. ${plural(left, "more round")} for your goal`;
    }
    return { hint, title: `${streak}-day streak` };
  }
  return { hint: "A round a day starts one", title: "No streak yet" };
}

/**
 * The streak, or the pledge while it runs: "Day 3 of 7" says more to a new
 * learner than a streak of two.
 */
function Rhythm({ data, goalMet }: { data: TodayData; goalMet: boolean }) {
  const { hint, title } = rhythmCopy(data, goalMet);
  return (
    <View className="flex-row items-center justify-between gap-3">
      <View className="shrink gap-px">
        <Text className="text-foreground font-sans-semibold text-[17px]">
          {title}
        </Text>
        <Text className="text-muted-foreground font-sans text-[13px]">
          {hint}
        </Text>
      </View>
      <StreakDots today={data.date} week={data.week} />
    </View>
  );
}

/** "8 reviews" with a strength glyph, "4 new" with a plus. */
function Mix({ newWords, reviews }: { reviews: number; newWords: number }) {
  return (
    <View className="flex-row gap-4">
      {reviews > 0 ? (
        <View className="flex-row items-center gap-1.5">
          <StageGlyph size={14} stage="solid" />
          <Text className="text-muted-foreground font-sans text-[15px]">
            {plural(reviews, "review")}
          </Text>
        </View>
      ) : null}
      {newWords > 0 ? (
        <View className="flex-row items-center gap-1.5">
          <Icon colorClassName="accent-stress" icon={CirclePlus} size={15} />
          <Text className="text-muted-foreground font-sans text-[15px]">
            {newWords} new
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function ActiveRound({
  session,
}: {
  session: NonNullable<TodayData["activeSession"]>;
}) {
  return (
    <DeckStack layers={session.remaining > 1}>
      <DeckHeader
        detail={`${session.remaining} of ${session.total} left`}
        title="Round in progress"
      />
      <Headwords preview={session.deck.preview} total={session.deck.words} />
      <Text className="text-muted-foreground font-sans text-[15px]">
        Answers so far are saved.
      </Text>
      <BigButton
        label="Continue round"
        onPress={() => study(session.id)}
        trailingIcon={ArrowRight}
      />
    </DeckStack>
  );
}

/** The day's one primary action: the round, as a deck of its headwords. */
function Round({ data, goalMet }: { data: TodayData; goalMet: boolean }) {
  const { activeSession, next } = data;
  if (activeSession) {
    return <ActiveRound session={activeSession} />;
  }
  if (!next) {
    return (
      <View className="bg-card gap-1 rounded-[24px] p-[22px]">
        <Text className="text-foreground font-sans-semibold text-[17px]">
          All done for now
        </Text>
        <Text className="text-muted-foreground font-sans text-[15px] leading-[21px]">
          Nothing is due. Words come back as they start to fade.
        </Text>
      </View>
    );
  }
  const backlog = backlogLine(next);
  let title = "Today’s round";
  if (data.studiedWords === 0) {
    title = "Your first round";
  } else if (goalMet) {
    title = "Goal met. One more?";
  }
  return (
    <DeckStack>
      <DeckHeader
        detail={`${plural(next.deck.words, "word")} · ${next.estimatedMinutes} min`}
        title={title}
      />
      <Headwords preview={next.deck.preview} total={next.deck.words} />
      <Mix newWords={next.newWords} reviews={next.reviews + next.learning} />
      {backlog ? (
        <Text className="text-muted-foreground font-sans text-[15px] leading-[22px]">
          {backlog}
        </Text>
      ) : null}
      <BigButton
        label={goalMet ? "Another round" : "Start round"}
        onPress={() => startRound()}
        trailingIcon={ArrowRight}
        variant={goalMet ? "secondary" : "primary"}
      />
    </DeckStack>
  );
}

type OfflineStatus = ReturnType<typeof offlineToday>;

/** Without a connection: a round from the offline pack on this phone. */
function OfflineRound({ status }: { status: OfflineStatus }) {
  const { due, running, waiting } = status;
  return (
    <DeckStack>
      <DeckHeader
        detail={due > 0 ? `${plural(due, "word")} due` : "New words ready"}
        title={running ? "Round in progress" : "Study offline"}
      />
      <Text className="text-muted-foreground font-sans text-[15px] leading-[22px]">
        {offlineRoundLine("this phone", waiting)}
      </Text>
      <BigButton
        label={running ? "Continue round" : "Start round"}
        onPress={() => router.push(offlineRound(running?.id))}
        trailingIcon={ArrowRight}
      />
    </DeckStack>
  );
}

/** Offline study's state while the phone has no connection, else null. */
function useOffline(refresh: () => void): OfflineStatus | null {
  const online = useOnline();
  const focused = useIsFocused();
  const data = useOfflineData(offlineStore);
  useOfflineSync({
    active: online && focused,
    client,
    onSynced: refresh,
    store: offlineStore,
  });
  if (online || !data) {
    return null;
  }
  // oxlint-disable-next-line react/purity -- read fresh on every render; Today re-renders on focus and when the data changes
  const status = offlineToday(data, new Date(), timeZone());
  return status.ready ? status : null;
}

/** How much of what they've studied they'd recall right now. */
function Recall({
  history,
  recall,
  studied,
}: {
  history: readonly number[];
  recall: number;
  studied: number;
}) {
  return (
    <Link asChild href="/progress">
      <PressableFeedback
        accessibilityLabel={`Recall today: ${recall} of ${studied} words you’ve studied`}
        accessibilityRole="link"
        className="flex-row items-center gap-3.5 px-0.5"
      >
        <View className="flex-1">
          <Text className="text-muted-foreground font-sans-semibold text-[13px]">
            Recall today
          </Text>
          <View className="flex-row items-baseline gap-2">
            <Text className="text-foreground font-headword-semibold text-[40px] leading-[56px] tracking-[-0.4px]">
              {recall}
            </Text>
            <Text className="text-muted-foreground shrink font-sans text-[15px]">
              of {plural(studied, "word")} you’ve studied
            </Text>
          </View>
        </View>
        <Sparkline values={history} />
        <Icon
          colorClassName="accent-muted-foreground"
          icon={ChevronRight}
          size={18}
        />
      </PressableFeedback>
    </Link>
  );
}

function WordsToWatch({ words }: { words: TodayData["wordsToWatch"] }) {
  return (
    <ListGroup header="Words to watch">
      {words.map((word) => (
        <ListRow
          accessory={<StageGlyph stage={word.stage} />}
          chevron
          key={word.slug}
          label={
            <View className="flex-row items-baseline gap-3">
              <Stressed
                className="font-headword text-[21px] leading-[30px]"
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
        />
      ))}
    </ListGroup>
  );
}

function TodaySkeleton() {
  return (
    <Screen eyebrow=" " inTabs title="Today">
      <Skeleton className="h-10 w-full rounded-[12px]" />
      <Skeleton className="h-72 w-full rounded-[24px]" />
      <Skeleton className="h-14 w-2/3 rounded-[12px]" />
    </Screen>
  );
}

/**
 * Keeps the week of reminders rolling (quiet today once a round is in),
 * and opens the round a tapped reminder asked for.
 */
function useReminders(data: TodayData | undefined) {
  const { round } = useLocalSearchParams<{ round?: string }>();
  const studiedToday = data?.week.at(-1)?.studied === true;
  const date = data?.date;
  useEffect(() => {
    if (date) {
      void refreshReminder(studiedToday);
    }
  }, [date, studiedToday]);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!(round && data) || opened.current === round) {
      return;
    }
    opened.current = round;
    router.setParams({ round: undefined });
    if (data.activeSession) {
      study(data.activeSession.id);
    } else if (data.next) {
      startRound();
    }
  }, [round, data]);
}

/** Today (spec §7.2, deck redesign): the round first, then how memory holds. */
export default function Today() {
  const today = useQuery(
    orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
  );
  const queryClient = useQueryClient();
  // Answers a closed tab or app never sent land now, then Today refreshes.
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
  }, [queryClient]);
  useFlushOutbox(client, outbox, refresh);
  const offline = useOffline(refresh);
  const { data } = today;
  useReminders(data);

  if (cannotLoad(today)) {
    if (offline) {
      return (
        <Screen inTabs title="Today">
          <OfflineBanner ready />
          <OfflineRound status={offline} />
        </Screen>
      );
    }
    return (
      <Screen inTabs title="Today">
        <LoadNotice query={today} />
      </Screen>
    );
  }
  if (!data) {
    return <TodaySkeleton />;
  }

  const goalMet = data.goal.done >= data.goal.target;
  const practice =
    !data.activeSession &&
    (goalMet || !data.next) &&
    data.studiedWords >= PRACTICE_MIN_WORDS;

  return (
    <Screen
      actions={<Avatar />}
      eyebrow={DATE.format(new Date(`${data.date}T00:00:00Z`))}
      inTabs
      refreshControl={
        <RefreshControl
          onRefresh={async () => {
            await today.refetch();
          }}
          refreshing={today.isRefetching}
        />
      }
      title="Today"
    >
      <OfflineBanner ready={offline !== null} />
      <Animated.View className="gap-[22px]" entering={FadeInDown.duration(260)}>
        <Rhythm data={data} goalMet={goalMet} />
        {offline ? (
          <OfflineRound status={offline} />
        ) : (
          <Round data={data} goalMet={goalMet} />
        )}
      </Animated.View>

      {practice ? (
        <Animated.View entering={FadeIn.delay(120)}>
          <ListGroup>
            <ListRow
              chevron
              detail="Games for stress, cases, aspect and more. Your schedule stays as it is."
              label="Practice"
              leading={
                <View className="bg-primary/12 size-9 items-center justify-center rounded-full">
                  <Icon
                    colorClassName="accent-primary"
                    icon={Shuffle}
                    size={18}
                  />
                </View>
              }
              onPress={() => router.push("/practice")}
            />
          </ListGroup>
        </Animated.View>
      ) : null}

      {data.studiedWords > 0 ? (
        <Recall
          history={data.recallHistory}
          recall={data.recallToday}
          studied={data.studiedWords}
        />
      ) : null}

      {data.wordsToWatch.length > 0 ? (
        <WordsToWatch words={data.wordsToWatch} />
      ) : null}
    </Screen>
  );
}
