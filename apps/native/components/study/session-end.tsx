import { offlineSavedLine } from "@rooted-ru/client/offline/copy";
import { landings, summary } from "@rooted-ru/client/study/state";
import type { Landing, StudyState } from "@rooted-ru/client/study/state";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { cn } from "heroui-native";
import { Sprout } from "lucide-react-native";
import { useEffect } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { analytics } from "@/lib/analytics";
import { takeFirstRoundOffer } from "@/lib/billing";
import { haptic } from "@/lib/haptics";
import { offlineRound } from "@/lib/offline";
import { startRound } from "@/lib/round";
import { orpc, timeZone } from "@/utils/orpc";

import { STAGE_LABELS } from "../stage-dot";
import type { Stage } from "../stage-dot";
import { StageGlyph } from "../stage-glyph";
import { Stressed } from "../stressed";
import { BigButton } from "../ui/big-button";
import { Icon } from "../ui/icon";

const LANES: readonly Stage[] = ["learning", "growing", "solid", "rooted"];
const STRESS = /́/gu;

/**
 * Back to Today; after the very first round, by way of Premium. The offer
 * needs a connection, so an offline round waits for an online one.
 */
async function done(offline: boolean) {
  if (!offline && (await takeFirstRoundOffer())) {
    router.replace({ params: { from: "first_round" }, pathname: "/premium" });
    return;
  }
  router.dismissTo("/today");
}

function Stat({
  delta,
  first = false,
  label,
  value,
}: {
  label: string;
  value: string;
  delta?: number | null;
  first?: boolean;
}) {
  return (
    <View
      accessibilityLabel={`${label}: ${value}`}
      accessible
      className={cn(
        "flex-1 gap-0.5 py-3.5",
        !first && "border-border border-l pl-4"
      )}
    >
      <View className="flex-row items-baseline gap-1">
        <Text className="text-foreground font-headword-semibold text-[28px] leading-[40px]">
          {value}
        </Text>
        {delta ? (
          <Text className="text-stage-solid font-sans-semibold text-[13px]">
            {delta > 0 ? `+${delta}` : delta}
          </Text>
        ) : null}
      </View>
      <Text className="text-muted-foreground font-sans text-[13px]">
        {label}
      </Text>
    </View>
  );
}

const MOVED_LABEL: Record<Landing["moved"], string> = {
  arrived: "",
  down: ", moved down",
  same: "",
  up: ", moved up",
};

function LandedWord({ landing }: { landing: Landing }) {
  return (
    <Pressable
      accessibilityLabel={`${landing.word.lemma.replace(STRESS, "")}${MOVED_LABEL[landing.moved]}`}
      accessibilityRole="link"
      className="flex-row items-baseline active:opacity-60"
      hitSlop={4}
      onPress={() =>
        router.push({
          params: { slug: landing.word.slug },
          pathname: "/words/[slug]",
        })
      }
    >
      <Stressed
        className="font-headword text-[20px] leading-[30px]"
        text={landing.word.lemma}
      />
      {landing.moved === "up" ? (
        <Text className="text-stage-solid font-sans-semibold text-[14px]">
          {" "}
          ↑
        </Text>
      ) : null}
      {landing.moved === "down" ? (
        <Text className="text-forgot font-sans-semibold text-[14px]"> ↓</Text>
      ) : null}
    </Pressable>
  );
}

/** "Where your words landed": one lane per stage, words placed in it. */
function Landed({ state }: { state: StudyState }) {
  const all = landings(state);
  const lanes = LANES.map((stage) => ({
    stage,
    words: all.filter((landing) => landing.stage === stage),
  })).filter((lane) => lane.words.length > 0);
  if (lanes.length === 0) {
    return null;
  }
  return (
    <View className="gap-1">
      <Text
        accessibilityRole="header"
        className="text-foreground font-sans-semibold text-[17px]"
      >
        Where your words landed
      </Text>
      {lanes.map((lane, index) => (
        <Animated.View
          entering={FadeInDown.delay(260 + index * 90).duration(320)}
          key={lane.stage}
        >
          <View
            className={cn(
              "flex-row items-start gap-3 py-3",
              index < lanes.length - 1 && "border-border border-b"
            )}
          >
            <View className="w-[92px] flex-row items-center gap-2 pt-[7px]">
              <StageGlyph stage={lane.stage} />
              <Text className="text-muted-foreground font-sans-medium text-[13px]">
                {STAGE_LABELS[lane.stage]}
              </Text>
            </View>
            <View className="flex-1 flex-row flex-wrap gap-x-3.5">
              {lane.words.map((landing) => (
                <LandedWord key={landing.word.id} landing={landing} />
              ))}
            </View>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

function headline(
  remembered: number,
  rated: number,
  after:
    | { streak: number; commitment: { day: number; days: number } | null }
    | undefined
) {
  const parts: string[] = [];
  if (rated > 0) {
    parts.push(
      `${remembered} of ${rated} ${rated === 1 ? "answer" : "answers"} right.`
    );
  }
  if (after?.commitment) {
    parts.push(`Day ${after.commitment.day} of ${after.commitment.days} kept.`);
  } else if (after && after.streak > 1) {
    parts.push(`${after.streak} days in a row now.`);
  }
  return parts.join(" ") || "Every word here is now on your schedule.";
}

/** The only place the app celebrates (product spec §7.4, deck redesign). */
export function SessionEnd({
  offline = false,
  recallBefore,
  state,
}: {
  state: StudyState;
  recallBefore: number | null;
  /** Studied from the offline pack: it counts once the phone syncs. */
  offline?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const today = useQuery(
    orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
  );
  const { answered, newWords, rememberedShare } = summary(state);
  const rated = state.answered.filter((answer) => answer.rating !== null);
  const remembered = rated.filter((answer) => answer.rating !== "again").length;
  const after = today.data;

  useEffect(() => {
    haptic.success();
    analytics.track("study_round_completed", {
      answered,
      new_words: newWords.length,
      remembered_share: rememberedShare ?? 0,
    });
    // The tallies are final once the round is complete, so this runs once.
  }, [answered, newWords.length, rememberedShare]);

  return (
    <View
      className="bg-background flex-1"
      style={{ paddingBottom: insets.bottom + 12 }}
    >
      <ScrollView
        contentContainerClassName="gap-[26px] px-6 pb-6"
        contentContainerStyle={{ paddingTop: insets.top + 48 }}
      >
        <View className="items-start gap-2.5">
          <Animated.View
            className="bg-primary size-12 items-center justify-center rounded-full"
            entering={ZoomIn.springify().damping(12)}
          >
            <Icon
              colorClassName="accent-primary-foreground"
              icon={Sprout}
              size={24}
              strokeWidth={2}
            />
          </Animated.View>
          <Animated.Text
            accessibilityRole="header"
            className="text-foreground font-headword-semibold text-[42px] leading-[58px] tracking-[-0.6px]"
            entering={FadeInDown.delay(80).duration(320)}
          >
            Round done.
          </Animated.Text>
          <Animated.Text
            className="text-muted-foreground font-sans text-[17px] leading-[24px]"
            entering={FadeIn.delay(160)}
          >
            {headline(remembered, rated.length, after)}
          </Animated.Text>
        </View>

        <Animated.View entering={FadeInDown.delay(180).duration(320)}>
          <View className="border-border flex-row border-y">
            <Stat
              first
              label="remembered"
              value={
                rememberedShare === null
                  ? "–"
                  : `${Math.round(rememberedShare * 100)}%`
              }
            />
            <Stat label="new words" value={String(newWords.length)} />
            <Stat
              delta={
                after && recallBefore !== null
                  ? after.recallToday - recallBefore
                  : null
              }
              label="recall today"
              value={after ? String(after.recallToday) : "–"}
            />
          </View>
        </Animated.View>

        <Landed state={state} />
        {offline ? (
          <Text className="text-muted-foreground px-1 font-sans text-[15px] leading-[21px]">
            {offlineSavedLine("this phone")}
          </Text>
        ) : null}
      </ScrollView>

      <View className="flex-row gap-3 px-4 pt-4">
        <BigButton
          className="flex-1"
          label="Another round"
          onPress={() =>
            offline
              ? router.replace(offlineRound())
              : startRound({ replace: true })
          }
          variant="light-primary"
        />
        <BigButton
          className="flex-1"
          label="Done"
          onPress={() => done(offline)}
        />
      </View>
    </View>
  );
}
