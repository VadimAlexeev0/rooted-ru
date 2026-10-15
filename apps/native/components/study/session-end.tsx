import { summary } from "@rooted-ru/client/study/state";
import type { StudyState } from "@rooted-ru/client/study/state";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Link, router } from "expo-router";
import { Button } from "heroui-native";
import { Sprout } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { useCSSVariable } from "uniwind";

import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { takeFirstRoundOffer } from "@/lib/billing";
import { newSessionId } from "@/lib/session-id";
import { orpc, timeZone } from "@/utils/orpc";

import { Container } from "../container";
import { StreakDots } from "../streak-dots";
import { Stressed } from "../stressed";
import { BigButton } from "../ui/big-button";
import { SectionLabel } from "../ui/screen-title";

function RecallFigure({
  after,
  before,
}: {
  after: number;
  before: number | null;
}) {
  if (before === null || before === after) {
    return (
      <Text className="font-headword-semibold text-foreground text-[40px] leading-[60px]">
        {after}
      </Text>
    );
  }
  // Sibling texts on one baseline: a smaller span nested in the big figure
  // gets clipped on Android.
  return (
    <View
      accessibilityLabel={`${before} before, ${after} now`}
      accessible
      className="flex-row items-baseline gap-2"
    >
      <Text className="font-headword-semibold text-muted-foreground text-2xl leading-[36px]">
        {before}
      </Text>
      <Text className="text-muted-foreground font-sans text-xl leading-[30px]">
        →
      </Text>
      <Text className="font-headword-semibold text-foreground text-[40px] leading-[60px]">
        {after}
      </Text>
    </View>
  );
}

/** Back to Today; after the very first round, by way of Premium. */
async function done() {
  if (await takeFirstRoundOffer()) {
    router.replace({ params: { from: "first_round" }, pathname: "/premium" });
    return;
  }
  router.dismissTo("/today");
}

/** After a guest's round: keep it by making an account (§7.1 step 6). */
function SaveProgress() {
  const { data: session } = authClient.useSession();
  const [dismissed, setDismissed] = useState(false);
  if (!session?.user.isAnonymous || dismissed) {
    return null;
  }
  return (
    <View className="bg-card border-primary/40 gap-3 rounded-[16px] border p-4">
      <Text className="font-sans-semibold text-foreground text-base">
        Save your progress
      </Text>
      <Text className="text-muted-foreground font-sans text-sm">
        Make a free account to keep these words on every device.
      </Text>
      <View className="flex-row gap-2">
        <Button
          onPress={() =>
            router.push({ params: { mode: "signup" }, pathname: "/login" })
          }
          size="sm"
        >
          <Button.Label>Save my progress</Button.Label>
        </Button>
        <Button onPress={() => setDismissed(true)} size="sm" variant="ghost">
          <Button.Label>Not now</Button.Label>
        </Button>
      </View>
    </View>
  );
}

/** The only place the app celebrates (product spec §7.4). */
export function SessionEnd({
  recallBefore,
  state,
}: {
  state: StudyState;
  recallBefore: number | null;
}) {
  const today = useQuery(
    orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
  );
  const primary = useCSSVariable("--accent");
  const { answered, newWords, rememberedShare } = summary(state);
  const after = today.data;

  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    analytics.track("study_round_completed", {
      answered,
      new_words: newWords.length,
      remembered_share: rememberedShare ?? 0,
    });
    // The tallies are final once the round is complete, so this runs once.
  }, [answered, newWords.length, rememberedShare]);

  return (
    <Container safeTop>
      <View className="flex-1 gap-5 px-5 pt-4 pb-4">
        <Animated.View
          className="items-center gap-1"
          entering={ZoomIn.duration(360).springify()}
        >
          <View className="bg-primary/12 mb-2 size-16 items-center justify-center rounded-full">
            <Sprout color={String(primary)} size={30} strokeWidth={1.5} />
          </View>
          <Text
            accessibilityRole="header"
            className="font-headword-semibold text-foreground text-[40px] leading-[60px]"
          >
            Round done.
          </Text>
          <Text className="text-muted-foreground font-sans-medium text-[15px]">
            {answered} cards
            {rememberedShare === null
              ? ""
              : ` · ${Math.round(rememberedShare * 100)}% remembered`}
          </Text>
        </Animated.View>

        {after ? (
          <Animated.View
            className="bg-card border-border gap-4 rounded-[24px] border p-5"
            entering={FadeInDown.delay(120).duration(280)}
          >
            <View className="gap-1">
              <Text className="text-muted-foreground font-sans-medium text-[13px]">
                Recall today
              </Text>
              <RecallFigure after={after.recallToday} before={recallBefore} />
              <Text className="text-muted-foreground font-sans text-sm">
                You’d likely recall {after.recallToday} words today.
              </Text>
            </View>
            <View className="bg-border h-px" />
            <View className="flex-row items-center justify-between">
              <Text className="font-sans-semibold text-foreground text-[15px]">
                {after.streak > 0 ? `${after.streak}-day streak` : "This week"}
              </Text>
              <StreakDots week={after.week} />
            </View>
          </Animated.View>
        ) : null}

        {newWords.length > 0 ? (
          <Animated.View
            className="gap-2"
            entering={FadeInDown.delay(200).duration(280)}
          >
            <SectionLabel>New words</SectionLabel>
            <View className="flex-row flex-wrap gap-2">
              {newWords.map((word) => (
                <Link
                  className="bg-card border-border rounded-full border px-3.5 py-2"
                  href={{
                    params: { slug: word.slug },
                    pathname: "/words/[slug]",
                  }}
                  key={word.id}
                >
                  <Stressed
                    className="font-headword text-[17px] leading-[26px]"
                    text={word.lemma}
                  />
                </Link>
              ))}
            </View>
          </Animated.View>
        ) : null}

        <SaveProgress />

        <View className="mt-auto gap-3">
          <BigButton label="Done" onPress={done} />
          <BigButton
            label="Another round"
            onPress={() =>
              router.replace({
                params: { id: newSessionId() },
                pathname: "/study",
              })
            }
            variant="secondary"
          />
        </View>
      </View>
    </Container>
  );
}
