import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Tabs } from "expo-router";
import { BookOpen, ChartNoAxesColumn, Sun } from "lucide-react-native";
import { useEffect } from "react";
import { View } from "react-native";
import type { ColorValue } from "react-native";
import { useCSSVariable } from "uniwind";

import { orpc, timeZone } from "@/utils/orpc";

interface IconProps {
  color: ColorValue;
  focused: boolean;
  size: number;
}

// The active tab's glyph fills in and thickens (deck redesign), so the
// current section reads without relying on colour alone.
const TodayIcon = ({ color, focused, size }: IconProps) => (
  <Sun
    color={String(color)}
    fill={focused ? String(color) : "none"}
    size={size + 2}
    strokeWidth={focused ? 2 : 1.75}
  />
);

const WordsIcon = ({ color, focused, size }: IconProps) => (
  <BookOpen
    color={String(color)}
    size={size + 2}
    strokeWidth={focused ? 2.25 : 1.75}
  />
);

const ProgressIcon = ({ color, focused, size }: IconProps) => (
  <ChartNoAxesColumn
    color={String(color)}
    size={size + 2}
    strokeWidth={focused ? 2.5 : 1.75}
  />
);

/** How long the other tabs wait, so Today's requests go first. */
const OTHER_TABS_MS = 1500;

/**
 * Today loads alongside the profile instead of after it, and the other tabs
 * load once Today is up, so switching to them shows their data at once.
 */
function usePrefetchTabs(onboarded: boolean) {
  const queryClient = useQueryClient();
  useEffect(() => {
    void queryClient.prefetchQuery(
      orpc.study.today.queryOptions({ input: { timeZone: timeZone() } })
    );
  }, [queryClient]);
  useEffect(() => {
    if (!onboarded) {
      return;
    }
    const timer = setTimeout(() => {
      void queryClient.prefetchQuery(
        orpc.progress.get.queryOptions({ input: { timeZone: timeZone() } })
      );
      void queryClient.prefetchQuery(
        orpc.words.saved.queryOptions({ input: { sort: "recent" } })
      );
      void queryClient.prefetchQuery(orpc.collections.list.queryOptions());
      void queryClient.prefetchQuery(orpc.billing.status.queryOptions());
    }, OTHER_TABS_MS);
    return () => clearTimeout(timer);
  }, [onboarded, queryClient]);
}

/** Today, Words and Progress (product spec §3). */
export default function TabsLayout() {
  const [primary, muted, background, border] = useCSSVariable([
    "--accent",
    "--muted",
    "--background",
    "--border",
  ]);
  const profile = useQuery(orpc.profile.get.queryOptions());
  usePrefetchTabs(profile.data?.onboarded === true);
  // New learners answer the onboarding questions before Today ever renders
  // (product spec §7.1), so it never flashes and redirects.
  if (profile.data?.onboarded === false) {
    return <Redirect href="/onboarding" />;
  }
  if (!profile.data && profile.isPending) {
    return <View className="bg-background flex-1" />;
  }
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: String(primary),
        tabBarInactiveTintColor: String(muted),
        tabBarLabelStyle: { fontFamily: "GolosText_500Medium", fontSize: 11 },
        tabBarStyle: {
          backgroundColor: String(background),
          borderTopColor: String(border),
          borderTopWidth: 0.5,
          elevation: 0,
        },
      }}
    >
      <Tabs.Screen
        name="today"
        options={{
          tabBarIcon: TodayIcon,
          title: "Today",
        }}
      />
      <Tabs.Screen
        name="words"
        options={{ tabBarIcon: WordsIcon, title: "Words" }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          tabBarIcon: ProgressIcon,
          title: "Progress",
        }}
      />
    </Tabs>
  );
}
