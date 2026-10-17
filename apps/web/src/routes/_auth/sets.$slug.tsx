import { levelsIn } from "@rooted-ru/client/words/enrichment";
import type { CefrLevel } from "@rooted-ru/client/words/enrichment";
import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { OptionGroup } from "@/components/option-group";
import { PageHeader } from "@/components/page-header";
import { WordList } from "@/components/word-row";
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
  const [level, setLevel] = useState<CefrLevel | "all">("all");
  const set = query.data;
  const levels = levelsIn(set?.words ?? []);
  // A level filter (display only) narrows the list and what "Add" queues.
  const words =
    set?.words.filter((w) => level === "all" || w.cefr === level) ?? [];
  const fresh = words.filter((w) => w.stage === "new" && !w.queued);

  return (
    <AppShell>
      <div className="grid gap-6">
        {set ? (
          <PageHeader
            back
            eyebrow={`${set.kind === "situation" ? "Situation" : "Theme"} · ${set.words.length} words`}
            title={set.title}
          />
        ) : (
          <PageHeader back />
        )}
        {query.isPending ? (
          <Skeleton className="h-64 w-full rounded-2xl" />
        ) : null}
        {query.isError ? (
          <p className="text-muted-foreground text-[17px]">
            We couldn’t find that set.
          </p>
        ) : null}
        {set ? (
          <>
            {set.description ? (
              <p className="text-muted-foreground -mt-2 text-[17px]/6">
                {set.description}
              </p>
            ) : null}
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
            <WordList words={words} />
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
