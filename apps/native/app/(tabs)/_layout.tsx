import { useQuery } from "@tanstack/react-query";
import { Redirect, Tabs } from "expo-router";
import { BookOpen, ChartNoAxesColumn, Sun } from "lucide-react-native";
import { View } from "react-native";
import type { ColorValue } from "react-native";
import { useCSSVariable } from "uniwind";

import { orpc } from "@/utils/orpc";

interface IconProps {
  color: ColorValue;
  size: number;
}

const TodayIcon = ({ color, size }: IconProps) => (
  <Sun color={String(color)} size={size} />
);

const WordsIcon = ({ color, size }: IconProps) => (
  <BookOpen color={String(color)} size={size} />
);

const ProgressIcon = ({ color, size }: IconProps) => (
  <ChartNoAxesColumn color={String(color)} size={size} />
);

/** Today, Words and Progress (product spec §3). */
export default function TabsLayout() {
  const [primary, muted, background, border] = useCSSVariable([
    "--accent",
    "--muted",
    "--background",
    "--border",
  ]);
  const profile = useQuery(orpc.profile.get.queryOptions());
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
        tabBarLabelStyle: { fontFamily: "GolosText_500Medium" },
        tabBarStyle: {
          backgroundColor: String(background),
          borderTopColor: String(border),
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
