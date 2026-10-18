import { cannotLoad } from "@rooted-ru/client/online";
import { dueLabel } from "@rooted-ru/client/progress/due";
import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";

import { AppShell } from "@/components/app-shell";
import { ListGroup, ListRow } from "@/components/list";
import { LoadNotice } from "@/components/load-notice";
import { PageHeader } from "@/components/page-header";
import { STAGE_LABELS } from "@/components/stage-dot";
import { StageGlyph } from "@/components/stage-glyph";
import { orpc, timeZone } from "@/utils/orpc";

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

const PAGE_SIZE = 50;

/** When the word comes back, from the learner's clock and zone. */
const dueWhen = (due: Date) => dueLabel(due, new Date(), timeZone());

const ABOUT: Record<StudiedStage, string> = {
  growing: "Recalled a few times; the gaps between reviews are widening.",
  learning: "New or recently forgotten. These come back within days.",
  rooted: "Held for months. They come back rarely, to stay put.",
  solid: "Reliable for weeks at a time.",
};

/** The words in one stage, soonest due first. */
function StageWords() {
  const { stage } = Route.useParams();
  const pages = useInfiniteQuery(
    orpc.progress.stage.infiniteOptions({
      getNextPageParam: (last, all) =>
        all.length * PAGE_SIZE < last.total ? all.length : undefined,
      initialPageParam: 0,
      input: (page: number) => ({ page, pageSize: PAGE_SIZE, stage }),
    })
  );
  const showMore = async () => {
    try {
      await pages.fetchNextPage();
    } catch {
      // The list keeps what it has; the button stays to try again.
    }
  };
  const first = pages.data?.pages[0];
  const data = first
    ? {
        items: pages.data?.pages.flatMap((page) => page.items) ?? [],
        total: first.total,
      }
    : undefined;
  return (
    <AppShell wide>
      <div className="grid max-w-3xl gap-6">
        <PageHeader
          back
          eyebrow={data ? `${data.total} words` : "\u00A0"}
          title={STAGE_LABELS[stage]}
        />
        <p className="text-muted-foreground -mt-2 flex items-center gap-2.5 text-[15px]">
          <StageGlyph size={16} stage={stage} />
          {ABOUT[stage]}
        </p>
        {cannotLoad(pages) ? <LoadNotice compact query={pages} /> : null}
        {data || cannotLoad(pages) ? null : (
          <Skeleton className="h-64 w-full rounded-2xl" />
        )}
        {data && data.items.length === 0 ? (
          <p className="text-muted-foreground text-[15px]">
            No words here yet.
          </p>
        ) : null}
        {data && data.items.length > 0 ? (
          <ListGroup>
            {data.items.map((word) => (
              <ListRow
                key={word.slug}
                label={
                  <span className="flex min-w-0 items-baseline gap-3">
                    <Stressed
                      className="font-headword text-xl/[29px]"
                      text={word.lemma}
                    />
                    <span className="text-muted-foreground min-w-0 flex-1 truncate text-[15px]">
                      {word.gloss}
                    </span>
                  </span>
                }
                params={{ slug: word.slug }}
                to="/words/$slug"
                value={
                  <span className="text-muted-foreground text-sm">
                    {dueWhen(word.due)}
                  </span>
                }
              />
            ))}
          </ListGroup>
        ) : null}
        {pages.hasNextPage ? (
          <Button
            className="justify-self-start"
            disabled={pages.isFetchingNextPage}
            onClick={showMore}
            variant="secondary"
          >
            {pages.isFetchingNextPage ? "Loading…" : "Show more"}
          </Button>
        ) : null}
      </div>
    </AppShell>
  );
}
