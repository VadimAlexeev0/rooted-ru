import { cn } from "@rooted-ru/ui/lib/utils";

const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "narrow",
});

/** Seven day dots, filled for days studied; no flames (product spec §7.2). */
export function StreakDots({
  week,
}: {
  week: { date: string; studied: boolean }[];
}) {
  return (
    <ol className="flex gap-2" aria-label="The last seven days">
      {week.map((day) => (
        <li className="flex flex-col items-center gap-1" key={day.date}>
          <span
            className={cn(
              "size-3 rounded-full",
              day.studied ? "bg-primary" : "border-border bg-card border"
            )}
          />
          <span className="text-muted-foreground text-[11px]" aria-hidden>
            {WEEKDAY.format(new Date(`${day.date}T00:00:00Z`))}
          </span>
          <span className="sr-only">
            {day.date}: {day.studied ? "studied" : "not studied"}
          </span>
        </li>
      ))}
    </ol>
  );
}
