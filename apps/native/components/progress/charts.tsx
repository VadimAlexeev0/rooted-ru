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
import { Link } from "expo-router";
import { cn } from "heroui-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";
import { useCSSVariable } from "uniwind";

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
const dateOf = (day: string) => new Date(`${day}T00:00:00Z`);

const HEIGHT = 96;

const MONTH = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  timeZone: "UTC",
});

/** Month names across the chart's span, ending at "Today". */
function monthTicks(history: ProgressView["recallHistory"]) {
  const months: string[] = [];
  for (const point of history.slice(0, -1)) {
    const month = MONTH.format(dateOf(point.date));
    if (!months.includes(month)) {
      months.push(month);
    }
  }
  if (months.length < 2) {
    const [first] = history;
    return [first ? SHORT_DATE.format(dateOf(first.date)) : "", "Today"];
  }
  return [...months.slice(-3), "Today"];
}

/** Recall at the end of each day since the learner started (up to 90). */
export function RecallChart({
  history,
}: {
  history: ProgressView["recallHistory"];
}) {
  const [width, setWidth] = useState(0);
  const [solid, border] = useCSSVariable(["--stage-solid", "--border"]);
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
            <Defs>
              <LinearGradient id="recall" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor={String(solid)} stopOpacity={0.22} />
                <Stop offset="1" stopColor={String(solid)} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path d={areaPath(values, box)} fill="url(#recall)" />
            <Path
              d={linePath(values, box)}
              fill="none"
              stroke={String(solid)}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2.5}
            />
            <Line
              stroke={String(border)}
              strokeWidth={1}
              x1={0}
              x2={width}
              y1={HEIGHT - 0.5}
              y2={HEIGHT - 0.5}
            />
          </Svg>
        ) : null}
      </View>
      <View className="flex-row justify-between">
        {monthTicks(history).map((label) => (
          <Text
            className="text-muted-foreground font-sans text-[12px]"
            key={label}
          >
            {label}
          </Text>
        ))}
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

/**
 * Stages as one segmented bar, then a legend of four counts; each count
 * opens its words.
 */
export function StageBar({ stages }: { stages: ProgressView["stages"] }) {
  const shares = stageShares(stages).filter(({ share }) => share > 0);
  return (
    <View className="gap-3">
      <View aria-hidden className="h-3 flex-row gap-[3px]">
        {shares.length === 0 ? (
          <View className="bg-foreground/8 flex-1 rounded-full" />
        ) : null}
        {shares.map(({ share, stage }, index) => (
          <View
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
      </View>
      <View className="flex-row">
        {STUDIED_STAGES.map((stage) => (
          <Link
            asChild
            href={{ params: { stage }, pathname: "/stage/[stage]" }}
            key={stage}
          >
            <Pressable
              accessibilityLabel={`${STAGE_LABELS[stage]}: ${stages[stage]} words`}
              accessibilityRole="link"
              className="flex-1 gap-0.5 active:opacity-60"
            >
              <Text className="text-foreground font-headword-semibold text-[22px] leading-[31px]">
                {stages[stage]}
              </Text>
              <View className="flex-row items-center gap-1.5">
                <StageGlyph size={11} stage={stage} />
                <Text className="text-muted-foreground font-sans text-[13px]">
                  {STAGE_LABELS[stage]}
                </Text>
              </View>
            </Pressable>
          </Link>
        ))}
      </View>
    </View>
  );
}

const HEAT = [
  "bg-foreground/7",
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
                "size-3.5 rounded-[4px]",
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
    <View className="h-32 flex-row items-end gap-2">
      {forecast.map((day, index) => (
        <View
          accessibilityLabel={`${index === 0 ? "Today" : WEEKDAY.format(dateOf(day.date))}: ${day.due} due`}
          accessible
          className="h-full flex-1 gap-1"
          key={day.date}
        >
          <View className="flex-1 justify-end">
            <View
              className="bg-stage-solid/75 w-full rounded-[4px]"
              style={{ height: `${Math.max(2, (day.due / top) * 100)}%` }}
            />
          </View>
          <Text className="text-foreground font-sans-semibold text-center text-[13px]">
            {day.due}
          </Text>
          <Text className="text-muted-foreground text-center font-sans text-[12px]">
            {index === 0 ? "Today" : WEEKDAY.format(dateOf(day.date))}
          </Text>
        </View>
      ))}
    </View>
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
  const [solid] = useCSSVariable(["--stage-solid"]);
  const points = sparkValues(values);
  if (points.length === 0) {
    return null;
  }
  return (
    <Svg
      accessibilityElementsHidden
      height={SPARK.height}
      importantForAccessibility="no-hide-descendants"
      width={SPARK.width}
    >
      <Defs>
        <LinearGradient id="spark" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={String(solid)} stopOpacity={0.2} />
          <Stop offset="1" stopColor={String(solid)} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={areaPath(points, SPARK)} fill="url(#spark)" />
      <Path
        d={linePath(points, SPARK)}
        fill="none"
        stroke={String(solid)}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
      />
    </Svg>
  );
}
