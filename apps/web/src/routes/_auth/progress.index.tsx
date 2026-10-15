import {
  recentHistory,
  roughRank,
  studiedDays,
} from "@rooted-ru/client/progress/charts";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import {
  ForecastBars,
  RecallChart,
  StageBar,
  StreakCalendar,
} from "@/components/progress/charts";
import { orpc, timeZone } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/progress/")({
  component: Progress,
  head: () => ({ meta: [{ title: "Progress · Rooted Russian" }] }),
});

function Panel({ children, title }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-card grid gap-4 rounded-lg border p-5">
      <h2 className="text-sm font-medium">{title}</h2>
      {children}
    </section>
  );
}

/** Honest progress from the memory model (product spec §7.7). */
function Progress() {
  const { data } = useQuery(
    orpc.progress.get.queryOptions({ input: { timeZone: timeZone() } })
  );

  if (!data) {
    return (
      <AppShell>
        <div className="grid gap-4 pt-4">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="grid gap-6 pt-4">
        <h1 className="text-[22px]/7 font-semibold">Progress</h1>

        <section className="bg-card shadow-raised grid gap-4 rounded-xl border p-6">
          <div className="grid gap-1">
            <h2 className="text-muted-foreground text-sm">Recall today</h2>
            <p className="font-headword text-[56px]/[60px] font-semibold">
              {data.recallToday}
            </p>
            <p className="text-muted-foreground text-sm">
              Of the {data.studiedWords} words you’ve studied, you’d likely
              recall {data.recallToday} today.
            </p>
          </div>
          {studiedDays(data.recallHistory) >= 3 ? (
            <RecallChart history={recentHistory(data.recallHistory)} />
          ) : (
            <p className="text-muted-foreground text-sm">
              The line fills in over your next few days of study.
            </p>
          )}
        </section>

        <Panel title="Stages">
          <StageBar stages={data.stages} />
        </Panel>

        <div className="grid gap-6 sm:grid-cols-2">
          <Panel
            title={data.streak > 0 ? `${data.streak}-day streak` : "Streak"}
          >
            <StreakCalendar calendar={data.calendar} />
          </Panel>
          <Panel title="Due this week">
            <ForecastBars forecast={data.forecast} />
          </Panel>
        </div>

        <Panel title="Level">
          {data.level ? (
            <div className="grid gap-1">
              <p className="font-headword text-2xl font-medium">
                You know roughly the top {roughRank(data.level.frontier)} words.
              </p>
              <p className="text-muted-foreground text-sm">
                Measured from how you answer new words, weighted by how common
                they are. New words come from just beyond this point.
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              Your level shows up after a round or two of new words.
            </p>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
