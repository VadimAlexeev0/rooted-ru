import { Tabs } from "expo-router";
import { ChartNoAxesColumn, Sun } from "lucide-react-native";
import type { ColorValue } from "react-native";
import { useCSSVariable } from "uniwind";

interface IconProps {
  color: ColorValue;
  size: number;
}

const TodayIcon = ({ color, size }: IconProps) => (
  <Sun color={String(color)} size={size} />
);

const ProgressIcon = ({ color, size }: IconProps) => (
  <ChartNoAxesColumn color={String(color)} size={size} />
);

/** Today and Progress (product spec §3); Words joins in M7. */
export default function TabsLayout() {
  const [primary, muted, background, border] = useCSSVariable([
    "--accent",
    "--muted",
    "--background",
    "--border",
  ]);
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
        name="progress"
        options={{
          tabBarIcon: ProgressIcon,
          title: "Progress",
        }}
      />
    </Tabs>
  );
}
