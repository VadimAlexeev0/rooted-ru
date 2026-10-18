import { cn } from "@rooted-ru/ui/lib/utils";

const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "narrow",
});

const LONG_DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "long",
});

const status = (studied: boolean, isToday: boolean) => {
  if (studied) {
    return "studied";
  }
  return isToday ? "not yet" : "not studied";
};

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
  return (
    <ol aria-label="The last seven days" className="flex gap-[9px]">
      {week.map((day) => {
        const date = new Date(`${day.date}T00:00:00Z`);
        const isToday = day.date === today;
        return (
          <li className="flex flex-col items-center gap-[5px]" key={day.date}>
            <span
              className={cn(
                "size-3 rounded-full",
                day.studied && "bg-stage-solid",
                !day.studied &&
                  (isToday
                    ? "border-primary border-[1.5px] border-dashed"
                    : "border-foreground/20 border-[1.5px]")
              )}
            />
            <span
              aria-hidden
              className={cn(
                "text-[11px]",
                isToday
                  ? "text-foreground font-semibold"
                  : "text-muted-foreground"
              )}
            >
              {WEEKDAY.format(date)}
            </span>
            <span className="sr-only">
              {LONG_DAY.format(date)}: {status(day.studied, isToday)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
