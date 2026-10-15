import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { WordRow } from "@/components/word-row";
import { analytics } from "@/lib/analytics";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/sets/$slug")({
  component: SetPage,
});

/** An Explore set: its words with stage dots and "Add set to study". */
function SetPage() {
  const { slug } = Route.useParams();
  const queryClient = useQueryClient();
  const query = useQuery(
    orpc.collections.get.queryOptions({ input: { slug } })
  );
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
  const set = query.data;
  const fresh = set?.words.filter((w) => w.stage === "new" && !w.queued) ?? [];

  return (
    <AppShell>
      <div className="grid gap-6 pt-4">
        <Button
          className="-ml-2 justify-self-start"
          nativeButton={false}
          render={<Link search={{ tab: "explore" }} to="/words" />}
          size="sm"
          variant="ghost"
        >
          <ArrowLeft /> Explore
        </Button>
        {query.isPending ? <Skeleton className="h-64 w-full" /> : null}
        {query.isError ? (
          <p className="text-lg">We couldn’t find that set.</p>
        ) : null}
        {set ? (
          <>
            <header className="grid gap-2">
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                {set.kind === "situation" ? "Situation" : "Theme"} ·{" "}
                {set.words.length} words
              </p>
              <h1 className="font-headword text-[34px]/[40px] font-medium">
                {set.title}
              </h1>
              {set.description ? (
                <p className="text-muted-foreground max-w-prose">
                  {set.description}
                </p>
              ) : null}
            </header>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={fresh.length === 0 || study.isPending}
                onClick={() => study.mutate({ slug })}
                size="lg"
              >
                Add set to study
              </Button>
              <span className="text-muted-foreground text-sm">
                {fresh.length === 0
                  ? "Every word here is studied or queued."
                  : `${fresh.length} new ${fresh.length === 1 ? "word comes" : "words come"} first in your next rounds, in this order.`}
              </span>
            </div>
            <ol className="bg-card divide-y rounded-lg border">
              {set.words.map((word) => (
                <WordRow key={word.id} word={word} />
              ))}
            </ol>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
