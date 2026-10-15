import { summary } from "@rooted-ru/client/study/state";
import type { StudyState } from "@rooted-ru/client/study/state";
import { useQuery } from "@tanstack/react-query";
import { Link, router } from "expo-router";
import { Button } from "heroui-native";
import { useState } from "react";
import { Text, View } from "react-native";

import { authClient } from "@/lib/auth-client";
import { newSessionId } from "@/lib/session-id";
import { orpc, timeZone } from "@/utils/orpc";

import { Container } from "../container";
import { StreakDots } from "../streak-dots";
import { Stressed } from "../stressed";

function RecallFigure({
  after,
  before,
}: {
  after: number;
  before: number | null;
}) {
  if (before === null || before === after) {
    return (
      <Text className="font-headword-semibold text-foreground text-[40px] leading-[44px]">
        {after}
      </Text>
    );
  }
  return (
    <Text
      accessibilityLabel={`${before} before, ${after} now`}
      className="font-headword-semibold text-foreground text-[40px] leading-[44px]"
    >
      <Text className="text-muted-foreground text-2xl">{before} → </Text>
      {after}
    </Text>
  );
}

/** After a guest's round: keep it by making an account (§7.1 step 6). */
function SaveProgress() {
  const { data: session } = authClient.useSession();
  const [dismissed, setDismissed] = useState(false);
  if (!session?.user.isAnonymous || dismissed) {
    return null;
  }
  return (
    <View className="bg-card border-primary/40 gap-3 rounded-lg border p-5">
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
  const { answered, newWords, rememberedShare } = summary(state);
  const after = today.data;

  return (
    <Container className="px-4">
      <View className="flex-1 justify-center gap-8 py-10">
        <View className="items-center gap-2">
          <Text
            accessibilityRole="header"
            className="font-headword-semibold text-foreground text-4xl"
          >
            Round done.
          </Text>
          <Text className="text-muted-foreground font-sans">
            {answered} cards
            {rememberedShare === null
              ? ""
              : ` · ${Math.round(rememberedShare * 100)}% remembered`}
          </Text>
        </View>

        {newWords.length > 0 ? (
          <View className="gap-3">
            <Text className="text-foreground font-sans-medium text-sm">
              New words
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {newWords.map((word) => (
                <Link
                  className="bg-card border-border rounded-md border px-3 py-1.5"
                  href={{
                    params: { slug: word.slug },
                    pathname: "/words/[slug]",
                  }}
                  key={word.id}
                >
                  <Stressed
                    className="font-headword text-base"
                    text={word.lemma}
                  />
                </Link>
              ))}
            </View>
          </View>
        ) : null}

        {after ? (
          <View className="bg-card border-border gap-4 rounded-lg border p-5">
            <View className="gap-1">
              <Text className="text-muted-foreground font-sans text-sm">
                Recall today
              </Text>
              <RecallFigure after={after.recallToday} before={recallBefore} />
              <Text className="text-muted-foreground font-sans text-sm">
                You’d likely recall {after.recallToday} words today.
              </Text>
            </View>
            <StreakDots week={after.week} />
          </View>
        ) : null}

        <SaveProgress />

        <View className="flex-row gap-3">
          <Button
            className="flex-1"
            onPress={() =>
              router.replace({
                params: { id: newSessionId() },
                pathname: "/study",
              })
            }
            size="lg"
            variant="secondary"
          >
            <Button.Label>Another round</Button.Label>
          </Button>
          <Button
            className="flex-1"
            onPress={() => router.dismissTo("/today")}
            size="lg"
          >
            <Button.Label>Done</Button.Label>
          </Button>
        </View>
      </View>
    </Container>
  );
}
