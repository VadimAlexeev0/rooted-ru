import type { ApiOutputs } from "@rooted-ru/client/api";
import {
  STUDIED_STAGES,
  areaPath,
  heatLevel,
  linePath,
  stageShares,
  weeks,
} from "@rooted-ru/client/progress/charts";
import { Link } from "expo-router";
import { cn } from "heroui-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Line, Path } from "react-native-svg";
import { useCSSVariable } from "uniwind";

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

const HEIGHT = 120;

/** Recall at the end of each day since the learner started (up to 90). */
export function RecallChart({
  history,
}: {
  history: ProgressView["recallHistory"];
}) {
  const [width, setWidth] = useState(0);
  const [primary, border] = useCSSVariable(["--accent", "--border"]);
  const values = history.map((point) => point.recall);
  const [first] = history;
  const last = history.at(-1);
  const box = { height: HEIGHT, width };
  return (
    <View className="gap-2">
      <View
        accessibilityLabel={`Recall since ${first ? SHORT_DATE.format(dateOf(first.date)) : "you started"}, from ${first?.recall ?? 0} to ${last?.recall ?? 0} words.`}
        accessible
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{ height: HEIGHT }}
      >
        {width > 0 ? (
          <Svg height={HEIGHT} width={width}>
            <Line
              stroke={String(border)}
              strokeWidth={1}
              x1={0}
              x2={width}
              y1={HEIGHT - 0.5}
              y2={HEIGHT - 0.5}
            />
            <Path
              d={areaPath(values, box)}
              fill={String(primary)}
              fillOpacity={0.12}
            />
            <Path
              d={linePath(values, box)}
              fill="none"
              stroke={String(primary)}
              strokeLinejoin="round"
              strokeWidth={2}
            />
          </Svg>
        ) : null}
      </View>
      <View className="flex-row justify-between">
        <Text className="text-muted-foreground font-sans text-xs">
          {first ? SHORT_DATE.format(dateOf(first.date)) : ""}
        </Text>
        <Text className="text-muted-foreground font-sans text-xs">Today</Text>
      </View>
    </View>
  );
}

const STAGE_BG = {
  growing: "bg-stage-growing",
  learning: "bg-stage-learning",
  rooted: "bg-stage-rooted",
  solid: "bg-stage-solid",
} as const;

/** One horizontal bar split by stage; each stage opens its words. */
export function StageBar({ stages }: { stages: ProgressView["stages"] }) {
  return (
    <View className="gap-3">
      <View className="bg-default h-3 w-full flex-row overflow-hidden rounded-full">
        {stageShares(stages).map(({ share, stage }) =>
          share > 0 ? (
            <View
              className={cn("h-full", STAGE_BG[stage])}
              key={stage}
              style={{ width: `${share * 100}%` }}
            />
          ) : null
        )}
      </View>
      <View className="flex-row flex-wrap gap-2">
        {STUDIED_STAGES.map((stage) => (
          <Link
            asChild
            href={{ params: { stage }, pathname: "/stage/[stage]" }}
            key={stage}
          >
            <Pressable
              accessibilityLabel={`${STAGE_LABELS[stage]}: ${stages[stage]} words`}
              className="border-border w-[48.5%] flex-row items-center gap-2 rounded-md border px-3 py-2.5 active:opacity-60"
            >
              <View className={cn("size-2.5 rounded-full", STAGE_BG[stage])} />
              <Text className="text-foreground flex-1 font-sans text-sm">
                {STAGE_LABELS[stage]}
              </Text>
              <Text className="text-foreground font-sans-semibold text-sm">
                {stages[stage]}
              </Text>
            </Pressable>
          </Link>
        ))}
      </View>
    </View>
  );
}

const HEAT = [
  "bg-default",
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
    <View
      accessibilityLabel={`Studied on ${days} of the last ${calendar.length} days.`}
      accessible
      className="flex-row justify-between"
    >
      {weeks(calendar).map((week) => (
        <View className="gap-1" key={week[0]?.date}>
          {week.map((day) => (
            <View
              className={cn(
                "size-3.5 rounded-[3px]",
                HEAT[heatLevel(day.sessions)]
              )}
              key={day.date}
            />
          ))}
        </View>
      ))}
    </View>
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
    <View className="h-36 flex-row items-end gap-2">
      {forecast.map((day, index) => (
        <View
          accessibilityLabel={`${index === 0 ? "Today" : WEEKDAY.format(dateOf(day.date))}: ${day.due} due`}
          accessible
          className="h-full flex-1 gap-1"
          key={day.date}
        >
          <View className="flex-1 justify-end">
            <View
              className="bg-primary/70 w-full rounded-t-sm"
              style={{ height: `${Math.max(2, (day.due / top) * 100)}%` }}
            />
          </View>
          <Text className="text-foreground font-sans-semibold text-center text-sm">
            {day.due}
          </Text>
          <Text className="text-muted-foreground text-center font-sans text-xs">
            {index === 0 ? "Today" : WEEKDAY.format(dateOf(day.date))}
          </Text>
        </View>
      ))}
    </View>
  );
}
