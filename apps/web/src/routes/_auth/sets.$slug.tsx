import { isPremiumRequired } from "@rooted-ru/client/billing/gate";
import { isNotFound } from "@rooted-ru/client/online";
import { levelsIn } from "@rooted-ru/client/words/enrichment";
import type { CefrLevel } from "@rooted-ru/client/words/enrichment";
import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Lock, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { LoadNotice } from "@/components/load-notice";
import { OptionGroup } from "@/components/option-group";
import { PageHeader } from "@/components/page-header";
import { WordList } from "@/components/word-row";
import { analytics } from "@/lib/analytics";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/sets/$slug")({
  component: SetPage,
});

/** A set that doesn't exist, or one that couldn't load right now. */
function SetProblem({
  query,
}: {
  query: { error: unknown; refetch: () => Promise<unknown> };
}) {
  if (isNotFound(query.error)) {
    return (
      <p className="text-muted-foreground text-[17px]">
        We couldn’t find that set.
      </p>
    );
  }
  return <LoadNotice compact query={query} />;
}

/** The set's kind, size, title and description. */
function SetHeading({
  summary,
}: {
  summary:
    | { count: number; description: string | null; kind: string; title: string }
    | undefined;
}) {
  if (!summary) {
    return <PageHeader back />;
  }
  return (
    <>
      <PageHeader
        back
        eyebrow={`${summary.kind === "situation" ? "Situation" : "Theme"} · ${summary.count} words`}
        title={summary.title}
      />
      {summary.description ? (
        <p className="text-muted-foreground -mt-2 text-[17px]/6">
          {summary.description}
        </p>
      ) : null}
    </>
  );
}

function LockedSet() {
  return (
    <div className="bg-card grid justify-items-start gap-4 rounded-2xl p-6">
      <span className="bg-primary/12 text-primary grid size-12 place-items-center rounded-full">
        <Lock aria-hidden className="size-5" />
      </span>
      <div className="grid gap-1">
        <h2 className="text-xl font-semibold">This set is part of Premium</h2>
        <p className="text-muted-foreground text-[17px]/6">
          Free includes six starter sets. Premium opens all the rest.
        </p>
      </div>
      <Button
        className="h-12 rounded-2xl px-6 text-[16px] font-semibold"
        nativeButton={false}
        render={<Link search={{ from: "sets" }} to="/premium" />}
      >
        See Premium
      </Button>
    </div>
  );
}

/** An Explore set: its words with stage dots and "Add set to study". */
function SetPage() {
  const { slug } = Route.useParams();
  const queryClient = useQueryClient();
  const query = useQuery({
    ...orpc.collections.get.queryOptions({ input: { slug } }),
    // A locked set stays locked; asking again won't help.
    retry: (count, error) => !isPremiumRequired(error) && count < 3,
  });
  const locked = isPremiumRequired(query.error);
  // A locked set isn't sent; the list of sets still names and counts it.
  const list = useQuery({
    ...orpc.collections.list.queryOptions(),
    enabled: locked,
  });
  const preview = locked
    ? list.data?.find((entry) => entry.slug === slug)
    : undefined;
  const study = useMutation(
    orpc.collections.study.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async ({ queued }, input) => {
        analytics().track("set_queued", { queued, set: input.slug });
        toast.success(
          queued === 1
            ? "1 word will come next in your rounds"
            : `${queued} words will come next in your rounds`
        );
        await queryClient.invalidateQueries();
      },
    })
  );
  const [level, setLevel] = useState<CefrLevel | "all">("all");
  const set = query.data;
  const levels = levelsIn(set?.words ?? []);
  // A level filter (display only) narrows the list and what "Add" queues.
  const words =
    set?.words.filter((w) => level === "all" || w.cefr === level) ?? [];
  const fresh = words.filter((w) => w.stage === "new" && !w.queued);
  const summary = set
    ? { ...set, count: set.words.length }
    : preview && { ...preview, count: preview.wordCount };

  return (
    <AppShell wide>
      <div
        className={cn(
          "grid gap-6 lg:items-start lg:gap-x-14",
          set ? "lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]" : "lg:max-w-xl"
        )}
      >
        {/* Desktops: the set and its actions stay beside the word list. */}
        <div className="contents lg:sticky lg:top-24 lg:grid lg:gap-6">
          <SetHeading summary={summary} />
          {query.isPending ? (
            <Skeleton className="h-64 w-full rounded-2xl" />
          ) : null}
          {locked ? <LockedSet /> : null}
          {query.isError && !locked ? <SetProblem query={query} /> : null}
          {set ? (
            <>
              <div className="grid gap-2">
                <Button
                  className="h-14 rounded-2xl text-[17px] font-semibold"
                  disabled={fresh.length === 0 || study.isPending}
                  onClick={() =>
                    study.mutate(
                      level === "all" ? { slug } : { levels: [level], slug }
                    )
                  }
                >
                  <Plus aria-hidden className="size-5" />
                  Add set to study
                </Button>
                <p className="text-muted-foreground px-1 text-[13px]/[18px]">
                  {fresh.length === 0
                    ? "Every word here is studied or in your next rounds."
                    : `${fresh.length} new ${fresh.length === 1 ? "word comes" : "words come"} first in your next rounds, in this order.`}
                </p>
              </div>
              {levels.length > 1 ? (
                <OptionGroup
                  hideLegend
                  layout="segmented"
                  legend="Level"
                  onChange={setLevel}
                  options={[
                    { label: "All", value: "all" as const },
                    ...levels.map((value) => ({ label: value, value })),
                  ]}
                  value={level}
                />
              ) : null}
            </>
          ) : null}
        </div>
        {set ? (
          <div className="lg:col-start-2 lg:row-span-6 lg:row-start-1">
            <WordList words={words} />
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
