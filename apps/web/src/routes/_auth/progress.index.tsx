import { cannotLoad } from "@rooted-ru/client/online";
import {
  recentHistory,
  roughRank,
  studiedDays,
} from "@rooted-ru/client/progress/charts";
import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Sprout } from "lucide-react";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { LoadNotice } from "@/components/load-notice";
import { PageHeader } from "@/components/page-header";
import {
  ForecastBars,
  RecallChart,
  StageBar,
  StreakCalendar,
} from "@/components/progress/charts";
import { WordList } from "@/components/word-row";
import { orpc, timeZone } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/progress/")({
  component: Progress,
  head: () => ({ meta: [{ title: "Progress · Rooted Russian" }] }),
});

/** A section on the page's ground: a small label, an optional aside. */
function Section({
  aside,
  children,
  title,
}: {
  title: string;
  aside?: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-muted-foreground text-[13px] font-semibold">
          {title}
        </h2>
        {aside ? (
          <span className="text-muted-foreground text-[13px]">{aside}</span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** Words the learner took out of rounds; each opens to Resume. */
function PausedWords() {
  const { data } = useQuery(orpc.study.paused.queryOptions());
  if (!data?.length) {
    return null;
  }
  return (
    <div className="lg:col-span-2">
      <Section aside={String(data.length)} title="Out of rounds">
        <WordList words={data} />
      </Section>
    </div>
  );
}

/** Honest progress from the memory model (spec §7.7, deck redesign). */
function Progress() {
  const query = useQuery(
    orpc.progress.get.queryOptions({ input: { timeZone: timeZone() } })
  );
  const { data } = query;

  if (cannotLoad(query)) {
    return (
      <AppShell>
        <LoadNotice query={query} />
      </AppShell>
    );
  }
  if (!data) {
    return (
      <AppShell>
        <div className="grid gap-5">
          <PageHeader title="Progress" />
          <output className="sr-only">Loading…</output>
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      </AppShell>
    );
  }

  if (data.studiedWords === 0) {
    return (
      <AppShell>
        <div className="grid gap-5">
          <PageHeader title="Progress" />
          <div className="grid justify-items-start gap-4 pt-4">
            <span className="bg-primary/12 text-primary grid size-12 place-items-center rounded-full">
              <Sprout aria-hidden className="size-6" />
            </span>
            <h2 className="font-headword text-[28px]/[39px] font-semibold">
              Progress starts with a round
            </h2>
            <p className="text-muted-foreground text-[17px]/6">
              After your first round you’ll see how many words you’d recall, how
              they grow from Learning to Rooted, and what’s due next.
            </p>
            <Button
              className="h-14 w-full rounded-2xl text-[17px] font-semibold"
              nativeButton={false}
              render={<Link to="/today" />}
            >
              Go to Today
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell wide>
      <div className="grid gap-8 lg:grid-cols-2 lg:items-start lg:gap-x-14 lg:gap-y-10">
        <div className="lg:col-span-2">
          <PageHeader title="Progress" />
        </div>

        <Section title="Recall today">
          <p className="-mt-3 flex items-center gap-3">
            <span className="font-headword text-[64px]/[84px] font-semibold tracking-[-0.02em]">
              {data.recallToday}
            </span>
            <span className="text-muted-foreground text-[17px]/[22px]">
              words you’d likely recall, of {data.studiedWords} studied
            </span>
          </p>
          {studiedDays(data.recallHistory) >= 3 ? (
            <RecallChart history={recentHistory(data.recallHistory)} />
          ) : (
            <p className="text-muted-foreground text-[15px]">
              The line fills in over your next few days of study.
            </p>
          )}
        </Section>

        <div className="grid content-start gap-8">
          <Section title="Stages">
            <StageBar stages={data.stages} />
          </Section>

          <Section title="Level">
            {data.level ? (
              <div className="grid gap-1">
                <p className="font-headword text-[22px]/[31px]">
                  You know roughly the top {roughRank(data.level.frontier)}{" "}
                  words.
                </p>
                <p className="text-muted-foreground text-[15px]">
                  Measured from how you answer new words, weighted by how common
                  they are. New words come from just beyond this point.
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground text-[15px]">
                Your level shows up after a round or two of new words.
              </p>
            )}
          </Section>
        </div>

        <div className="grid gap-8 sm:grid-cols-2 lg:col-span-2">
          <Section
            aside={data.streak > 0 ? `${data.streak}-day streak` : undefined}
            title="Last 16 weeks"
          >
            <StreakCalendar calendar={data.calendar} />
          </Section>
          <Section title="Due this week">
            <ForecastBars forecast={data.forecast} />
          </Section>
        </div>
        <PausedWords />
      </div>
    </AppShell>
  );
}
