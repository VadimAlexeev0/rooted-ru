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

/**
 * Seven day dots, filled for days studied; no flames (product spec §7.2).
 * Today waits as a dashed ring until its round is in.
 */
export function StreakDots({
  today,
  week,
}: {
  week: { date: string; studied: boolean }[];
  /** The learner's local date, to mark the day still open. */
  today?: string;
}) {
  const studied = week.filter((day) => day.studied).length;
  return (
    <View
      accessibilityLabel={`Studied ${studied} of the last seven days`}
      accessible
      className="flex-row gap-[9px]"
    >
      {week.map((day) => {
        const date = new Date(`${day.date}T00:00:00Z`);
        const isToday = day.date === today;
        return (
          <View
            accessibilityLabel={LONG_DAY.format(date)}
            className="items-center gap-[5px]"
            key={day.date}
          >
            <View
              className={cn(
                "size-3 rounded-full",
                day.studied && "bg-stage-solid",
                !day.studied &&
                  (isToday
                    ? "border-primary border-[1.5px] border-dashed"
                    : "border-foreground/18 border-[1.5px]")
              )}
            />
            <Text
              className={cn(
                "font-sans text-[11px]",
                isToday
                  ? "text-foreground font-sans-semibold"
                  : "text-muted-foreground"
              )}
            >
              {WEEKDAY.format(date)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
