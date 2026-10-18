import { loadProblem, PROBLEM_COPY, useOnline } from "@rooted-ru/client/online";
import { CloudOff, RefreshCw } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { authClient } from "@/lib/auth-client";

/**
 * What a screen shows when its data couldn't load: offline, a session to
 * Reconnect (spec §7.9), or a plain failure, each with one way forward.
 * Nothing here signs the learner out; Reconnect only re-checks the session.
 */
export function LoadNotice({
  compact = false,
  query,
}: {
  /** A section of a screen rather than the whole screen: smaller. */
  compact?: boolean;
  query: { error: unknown; refetch: () => Promise<unknown> };
}) {
  const online = useOnline();
  const problem = loadProblem(query.error, online);
  const copy = PROBLEM_COPY[problem];
  const [busy, setBusy] = useState(false);

  const retry = async () => {
    setBusy(true);
    if (problem === "signedOut") {
      authClient.$store.notify("$sessionSignal");
    }
    try {
      await query.refetch();
    } catch {
      // The query keeps its error, and this notice stays up.
    }
    setBusy(false);
  };

  if (compact) {
    return (
      <View
        accessibilityRole="alert"
        className="bg-card gap-3 rounded-[16px] p-5"
      >
        <View className="gap-1">
          <Text className="font-sans-semibold text-foreground text-[17px]">
            {copy.title}
          </Text>
          <Text className="text-muted-foreground font-sans text-[15px] leading-[21px]">
            {copy.body}
          </Text>
        </View>
        <BigButton
          isLoading={busy}
          label={copy.action}
          onPress={retry}
          variant="secondary"
        />
      </View>
    );
  }
  return (
    <Animated.View
      className="flex-1 items-center justify-center gap-6 px-6 py-16"
      entering={FadeIn.duration(200)}
    >
      <View className="bg-foreground/6 size-16 items-center justify-center rounded-full">
        <Icon
          colorClassName="accent-muted-foreground"
          icon={problem === "offline" ? CloudOff : RefreshCw}
          size={28}
          strokeWidth={1.75}
        />
      </View>
      <View className="items-center gap-2">
        <Text
          accessibilityRole="header"
          className="font-headword-semibold text-foreground text-center text-[26px] leading-[34px]"
        >
          {copy.title}
        </Text>
        <Text className="text-muted-foreground max-w-[300px] text-center font-sans text-[16px] leading-[23px]">
          {copy.body}
        </Text>
      </View>
      <View className="w-full max-w-[320px]">
        <BigButton
          isLoading={busy}
          label={copy.action}
          onPress={retry}
          variant="secondary"
        />
      </View>
    </Animated.View>
  );
}

/** A slim line while offline over data that's already on screen. */
export function OfflineBanner({
  ready = false,
}: {
  /** Offline study is on and its pack is fresh. */
  ready?: boolean;
}) {
  const online = useOnline();
  if (online) {
    return null;
  }
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      className="bg-foreground/6 flex-row items-center gap-2.5 rounded-[14px] px-4 py-3"
      entering={FadeIn.duration(200)}
    >
      <Icon
        colorClassName="accent-muted-foreground"
        icon={CloudOff}
        size={18}
      />
      <Text className="text-muted-foreground flex-1 font-sans text-[14px] leading-[19px]">
        {ready
          ? "You’re offline. Rounds you study now sync when you’re back."
          : "You’re offline. Turn on Offline study in Settings to keep studying without a connection."}
      </Text>
    </Animated.View>
  );
}
