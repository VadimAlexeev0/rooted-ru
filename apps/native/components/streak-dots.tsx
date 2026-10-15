import { cn } from "heroui-native";
import { Text, View } from "react-native";

const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "narrow",
});

const LONG_DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "long",
});

/** Seven day dots, filled for days studied; no flames (product spec §7.2). */
export function StreakDots({
  week,
}: {
  week: { date: string; studied: boolean }[];
}) {
  const studied = week.filter((day) => day.studied).length;
  return (
    <View
      accessibilityLabel={`Studied ${studied} of the last seven days`}
      accessible
      className="flex-row gap-2"
    >
      {week.map((day) => {
        const date = new Date(`${day.date}T00:00:00Z`);
        return (
          <View
            className="items-center gap-1"
            key={day.date}
            accessibilityLabel={LONG_DAY.format(date)}
          >
            <View
              className={cn(
                "size-3 rounded-full",
                day.studied ? "bg-primary" : "border-border bg-card border"
              )}
            />
            <Text className="text-muted-foreground font-sans text-[11px]">
              {WEEKDAY.format(date)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
