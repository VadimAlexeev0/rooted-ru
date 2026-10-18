import { premiumLocked } from "@rooted-ru/client/billing/gate";
import { MODE_COPY, MODE_ORDER } from "@rooted-ru/client/practice/modes";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Lock } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/practice/")({
  component: PracticeHub,
});

/**
 * Every practice game (docs/practice-modes.md). A game opens once the
 * learner has studied enough for it; practice never touches the schedule.
 */
function PracticeHub() {
  const { data } = useQuery(orpc.practice.modes.queryOptions());
  const { data: billing } = useQuery(orpc.billing.status.queryOptions());
  const locked = premiumLocked(billing);
  const available = new Map(data?.map((each) => [each.mode, each.available]));
  return (
    <AppShell wide>
      <div className="grid gap-7">
        <div className="grid gap-2">
          <PageHeader back title="Practice" />
          <p className="text-muted-foreground max-w-xl text-[17px]">
            Short games built from the words you’ve studied. They don’t change
            when words come back for review.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {MODE_ORDER.map((mode) => {
            const copy = MODE_COPY[mode];
            const ready = available.get(mode);
            const body = (
              <>
                <Stressed
                  className="font-headword text-primary text-[26px]/10 text-balance"
                  text={copy.sample}
                />
                <span className="grid gap-1">
                  <span className="flex items-center gap-2 text-[17px] font-semibold">
                    {copy.title}
                    {locked ? (
                      <span className="bg-foreground/6 text-muted-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold">
                        <Lock
                          aria-hidden
                          className="size-3"
                          strokeWidth={2.25}
                        />
                        Premium
                      </span>
                    ) : null}
                  </span>
                  <span className="text-muted-foreground text-[15px]/5">
                    {ready === false ? copy.needs : copy.blurb}
                  </span>
                </span>
              </>
            );
            const tile =
              "flex h-full min-h-44 flex-col justify-between gap-4 rounded-[20px] p-5";
            if (!data) {
              return (
                <li key={mode}>
                  <Skeleton className="h-44 rounded-[20px]" />
                </li>
              );
            }
            if (ready === false && !locked) {
              return (
                <li key={mode}>
                  <div className={cn(tile, "bg-card/50 opacity-60")}>
                    {body}
                  </div>
                </li>
              );
            }
            return (
              <li key={mode}>
                <Link
                  className={cn(
                    tile,
                    "bg-card hover:bg-card/70 focus-visible:ring-ring/50 transition-colors outline-none focus-visible:ring-2"
                  )}
                  params={{ mode }}
                  to="/practice/$mode"
                >
                  {body}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </AppShell>
  );
}
