import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { STAGE_LABELS, StageDot } from "@/components/stage-dot";
import { orpc } from "@/utils/orpc";

const STAGES = ["learning", "growing", "solid", "rooted"] as const;
type StudiedStage = (typeof STAGES)[number];

export const Route = createFileRoute("/_auth/progress/$stage")({
  component: StageWords,
  params: {
    parse: ({ stage }) => {
      if (!STAGES.includes(stage as StudiedStage)) {
        throw notFound();
      }
      return { stage: stage as StudiedStage };
    },
    stringify: ({ stage }) => ({ stage }),
  },
});

const DUE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

function dueLabel(due: Date) {
  return due.getTime() <= Date.now() ? "Due now" : `Due ${DUE.format(due)}`;
}

/** The words in one stage, soonest due first. */
function StageWords() {
  const { stage } = Route.useParams();
  const { data } = useQuery(
    orpc.progress.stage.queryOptions({ input: { stage } })
  );
  return (
    <AppShell>
      <div className="grid gap-6 pt-4">
        <div className="grid gap-2">
          <Button
            className="-ml-2 justify-self-start"
            nativeButton={false}
            render={<Link to="/progress" />}
            size="sm"
            variant="ghost"
          >
            <ArrowLeft /> Progress
          </Button>
          <h1 className="flex items-center gap-3 text-[22px]/7 font-semibold">
            <StageDot showLabel={false} stage={stage} />
            {STAGE_LABELS[stage]}
            {data ? (
              <span className="text-muted-foreground font-normal tabular-nums">
                {data.total}
              </span>
            ) : null}
          </h1>
        </div>
        {data ? null : <Skeleton className="h-64 w-full" />}
        {data && data.items.length === 0 ? (
          <p className="text-muted-foreground">No words here yet.</p>
        ) : null}
        {data && data.items.length > 0 ? (
          <ul className="bg-card divide-y rounded-lg border">
            {data.items.map((word) => (
              <li key={word.slug}>
                <Link
                  className="hover:bg-muted flex items-baseline gap-4 px-4 py-3"
                  params={{ slug: word.slug }}
                  to="/words/$slug"
                >
                  <Stressed
                    className="font-headword text-lg"
                    text={word.lemma}
                  />
                  <span className="text-muted-foreground flex-1 truncate text-sm">
                    {word.gloss}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {dueLabel(word.due)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </AppShell>
  );
}
