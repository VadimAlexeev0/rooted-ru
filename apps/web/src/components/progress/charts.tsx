import type { ApiOutputs } from "@rooted-ru/client/api";
import {
  STUDIED_STAGES,
  areaPath,
  heatLevel,
  linePath,
  stageShares,
  weeks,
} from "@rooted-ru/client/progress/charts";
import { cn } from "@rooted-ru/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import { STAGE_LABELS } from "../stage-dot";

type ProgressView = ApiOutputs["progress"]["get"];

const SHORT_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "short",
});
const dateOf = (day: string) => new Date(`${day}T00:00:00Z`);

const BOX = { height: 120, width: 600 };

/** Recall at the end of each day since the learner started (up to 90). */
export function RecallChart({
  history,
}: {
  history: ProgressView["recallHistory"];
}) {
  const values = history.map((point) => point.recall);
  const [first] = history;
  const last = history.at(-1);
  const peak = Math.max(0, ...values);
  return (
    <figure className="grid gap-2">
      <svg
        className="h-32 w-full overflow-visible"
        preserveAspectRatio="none"
        viewBox={`0 0 ${BOX.width} ${BOX.height}`}
      >
        <title>
          {`Recall since ${first ? SHORT_DATE.format(dateOf(first.date)) : "you started"}, from ${first?.recall ?? 0} to ${last?.recall ?? 0} words.`}
        </title>
        <line
          className="stroke-border"
          vectorEffect="non-scaling-stroke"
          x1={0}
          x2={BOX.width}
          y1={BOX.height}
          y2={BOX.height}
        />
        <path className="fill-primary/10" d={areaPath(values, BOX)} />
        <path
          className="stroke-primary"
          d={linePath(values, BOX)}
          fill="none"
          strokeLinejoin="round"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <figcaption className="text-muted-foreground flex justify-between text-xs">
        <span>{first ? SHORT_DATE.format(dateOf(first.date)) : null}</span>
        <span>Peak {peak}</span>
        <span>Today</span>
      </figcaption>
    </figure>
  );
}

const STAGE_BG = {
  growing: "bg-stage-growing",
  learning: "bg-stage-learning",
  rooted: "bg-stage-rooted",
  solid: "bg-stage-solid",
} as const;

/** One horizontal bar split by stage; each stage links to its words. */
export function StageBar({ stages }: { stages: ProgressView["stages"] }) {
  const shares = stageShares(stages);
  return (
    <div className="grid gap-3">
      <div
        aria-hidden
        className="bg-muted flex h-3 w-full overflow-hidden rounded-full"
      >
        {shares.map(({ share, stage }) =>
          share > 0 ? (
            <span
              className={cn("h-full", STAGE_BG[stage])}
              key={stage}
              style={{ width: `${share * 100}%` }}
            />
          ) : null
        )}
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STUDIED_STAGES.map((stage) => (
          <li key={stage}>
            <Link
              className="hover:bg-muted focus-visible:ring-ring/50 flex items-center gap-2 rounded-md border px-3 py-2 outline-none focus-visible:ring-2"
              params={{ stage }}
              to="/progress/$stage"
            >
              <span
                aria-hidden
                className={cn("size-2.5 rounded-full", STAGE_BG[stage])}
              />
              <span className="text-sm">{STAGE_LABELS[stage]}</span>
              <span className="ml-auto text-sm font-semibold tabular-nums">
                {stages[stage]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const HEAT = [
  "bg-muted",
  "bg-primary/35",
  "bg-primary/65",
  "bg-primary",
] as const;

/** Sixteen weeks of finished sessions, one column per week. */
export function StreakCalendar({
  calendar,
}: {
  calendar: ProgressView["calendar"];
}) {
  const days = calendar.filter((day) => day.sessions > 0).length;
  return (
    <figure className="grid gap-2">
      <p className="sr-only">
        Studied on {days} of the last {calendar.length} days.
      </p>
      <div
        aria-hidden
        className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto"
      >
        {weeks(calendar).flatMap((week) =>
          week.map((day) => (
            <span
              className={cn(
                "size-3 rounded-[3px] sm:size-3.5",
                HEAT[heatLevel(day.sessions)]
              )}
              key={day.date}
              title={`${SHORT_DATE.format(dateOf(day.date))}: ${day.sessions} ${day.sessions === 1 ? "round" : "rounds"}`}
            />
          ))
        )}
      </div>
      <figcaption className="text-muted-foreground flex items-center gap-1.5 text-xs">
        Fewer
        {HEAT.map((tone) => (
          <span
            aria-hidden
            className={cn("size-3 rounded-[3px]", tone)}
            key={tone}
          />
        ))}
        More
      </figcaption>
    </figure>
  );
}

/** Reviews due on each of the next seven days. */
export function ForecastBars({
  forecast,
}: {
  forecast: ProgressView["forecast"];
}) {
  const top = Math.max(1, ...forecast.map((day) => day.due));
  return (
    <ol className="grid h-36 grid-cols-7 items-end gap-2">
      {forecast.map((day, index) => (
        <li
          className="grid h-full grid-rows-[1fr_auto_auto] gap-1"
          key={day.date}
        >
          <span className="flex items-end">
            <span
              className="bg-primary/70 w-full rounded-t-sm"
              style={{ height: `${Math.max(2, (day.due / top) * 100)}%` }}
            />
          </span>
          <span className="text-center text-sm font-semibold tabular-nums">
            {day.due}
          </span>
          <span className="text-muted-foreground text-center text-xs">
            {index === 0 ? "Today" : WEEKDAY.format(dateOf(day.date))}
          </span>
        </li>
      ))}
    </ol>
  );
}
