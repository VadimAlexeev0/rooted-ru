import type { ApiOutputs } from "@rooted-ru/client/api";
import {
  STUDIED_STAGES,
  areaPath,
  heatLevel,
  linePath,
  sparkValues,
  stageShares,
  weeks,
} from "@rooted-ru/client/progress/charts";
import { cn } from "@rooted-ru/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import { STAGE_LABELS } from "../stage-dot";
import { StageGlyph } from "../stage-glyph";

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
const LONG_DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "long",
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
        className="h-24 w-full overflow-visible"
        preserveAspectRatio="none"
        viewBox={`0 0 ${BOX.width} ${BOX.height}`}
      >
        <title>
          {`Recall since ${first ? SHORT_DATE.format(dateOf(first.date)) : "you started"}, from ${first?.recall ?? 0} to ${last?.recall ?? 0} words.`}
        </title>
        <defs>
          <linearGradient id="recall-fill" x1="0" x2="0" y1="0" y2="1">
            <stop
              offset="0"
              stopColor="var(--stage-solid)"
              stopOpacity={0.22}
            />
            <stop offset="1" stopColor="var(--stage-solid)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={areaPath(values, BOX)} fill="url(#recall-fill)" />
        <path
          className="stroke-stage-solid"
          d={linePath(values, BOX)}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2.5}
          vectorEffect="non-scaling-stroke"
        />
        <line
          className="stroke-border"
          vectorEffect="non-scaling-stroke"
          x1={0}
          x2={BOX.width}
          y1={BOX.height}
          y2={BOX.height}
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

/**
 * Stages as one segmented bar, then a legend of four counts; each count
 * links to its words.
 */
export function StageBar({ stages }: { stages: ProgressView["stages"] }) {
  const shares = stageShares(stages).filter(({ share }) => share > 0);
  return (
    <div className="grid gap-3">
      <div aria-hidden className="flex h-3 gap-[3px]">
        {shares.length === 0 ? (
          <span className="bg-foreground/[0.08] flex-1 rounded-full" />
        ) : null}
        {shares.map(({ share, stage }, index) => (
          <span
            className={cn(
              "h-full rounded-[2px]",
              STAGE_BG[stage],
              index === 0 && "rounded-l-full",
              index === shares.length - 1 && "rounded-r-full"
            )}
            key={stage}
            style={{ flexGrow: share }}
          />
        ))}
      </div>
      <ul className="grid grid-cols-4">
        {STUDIED_STAGES.map((stage) => (
          <li key={stage}>
            <Link
              className="focus-visible:ring-ring/50 grid gap-0.5 rounded-md outline-none hover:opacity-70 focus-visible:ring-2"
              params={{ stage }}
              to="/progress/$stage"
            >
              <span className="font-headword text-[22px]/[31px] font-semibold tabular-nums">
                {stages[stage]}
              </span>
              <span className="text-muted-foreground flex items-center gap-1.5 text-[13px]">
                <StageGlyph size={11} stage={stage} />
                {STAGE_LABELS[stage]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const HEAT = [
  "bg-foreground/[0.07]",
  "bg-stage-growing/70",
  "bg-stage-solid",
  "bg-stage-rooted",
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
                "size-3 rounded-[4px] sm:size-3.5",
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
            className={cn("size-3 rounded-[4px]", tone)}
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
    <ol
      aria-label="Reviews due in the next seven days"
      className="grid h-32 grid-cols-7 items-end gap-2"
    >
      {forecast.map((day, index) => (
        <li
          className="grid h-full grid-rows-[1fr_auto_auto] gap-1"
          key={day.date}
        >
          <span className="sr-only">
            {index === 0 ? "Today" : LONG_DAY.format(dateOf(day.date))}:{" "}
            {day.due} due
          </span>
          <span aria-hidden className="flex items-end">
            <span
              className="bg-stage-solid/75 w-full rounded-[4px]"
              style={{ height: `${Math.max(2, (day.due / top) * 100)}%` }}
            />
          </span>
          <span
            aria-hidden
            className="text-center text-sm font-semibold tabular-nums"
          >
            {day.due}
          </span>
          <span
            aria-hidden
            className="text-muted-foreground text-center text-xs"
          >
            {index === 0 ? "Today" : WEEKDAY.format(dateOf(day.date))}
          </span>
        </li>
      ))}
    </ol>
  );
}

const SPARK = { height: 36, width: 96 };
const NO_HISTORY: readonly number[] = [];

/**
 * Today's small line of recall over the last 30 days (spec §7.2). A Today
 * cached before the API sent a history has none, so it draws nothing.
 */
export function Sparkline({
  values = NO_HISTORY,
}: {
  values?: readonly number[];
}) {
  const points = sparkValues(values);
  if (points.length === 0) {
    return null;
  }
  return (
    <svg
      aria-hidden
      className="h-9 w-24 shrink-0 overflow-visible"
      viewBox={`0 0 ${SPARK.width} ${SPARK.height}`}
    >
      <defs>
        <linearGradient id="spark-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--stage-solid)" stopOpacity={0.2} />
          <stop offset="1" stopColor="var(--stage-solid)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={areaPath(points, SPARK)} fill="url(#spark-fill)" />
      <path
        className="stroke-stage-solid"
        d={linePath(points, SPARK)}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
      />
    </svg>
  );
}
