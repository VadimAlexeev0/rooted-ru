import { Stressed } from "@rooted-ru/ui/components/stressed";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";

import { AdminShell } from "@/components/admin/admin-shell";
import {
  Pager,
  ReviewBadge,
  ReviewButtons,
  Select,
} from "@/components/admin/bits";
import type { Review } from "@/components/admin/bits";
import { orpc } from "@/utils/orpc";

const PAGE_SIZE = 50;

export const Route = createFileRoute("/_auth/admin/sentences")({
  component: Sentences,
  validateSearch: z.object({
    page: z.number().int().min(0).optional(),
    review: z.enum(["pending", "approved", "rejected"]).optional(),
  }),
});

/** The sentence review queue; editing happens on each word's page. */
function Sentences() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const page = search.page ?? 0;
  const { data } = useQuery({
    ...orpc.admin.sentences.list.queryOptions({
      input: { page, pageSize: PAGE_SIZE, review: search.review },
    }),
    placeholderData: keepPreviousData,
  });
  const review = useMutation(
    orpc.admin.review.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.admin.key() }),
    })
  );
  const items = data?.items ?? [];

  return (
    <AdminShell
      actions={
        items.length > 0 ? (
          <>
            <span className="text-muted-foreground self-center text-sm">
              This page
            </span>
            <ReviewButtons
              disabled={review.isPending}
              onReview={(state) =>
                review.mutate({
                  ids: items.map((s) => s.id),
                  review: state,
                  target: "sentence",
                })
              }
            />
          </>
        ) : null
      }
      title="Sentences"
    >
      <Select
        aria-label="Review state"
        className="w-48"
        onChange={(event) =>
          navigate({
            search: {
              review: (event.target.value || undefined) as Review | undefined,
            },
          })
        }
        value={search.review ?? ""}
      >
        <option value="">Any state</option>
        <option value="pending">Pending</option>
        <option value="approved">Approved</option>
        <option value="rejected">Rejected</option>
      </Select>
      <ul className="bg-card divide-y rounded-lg border">
        {items.map((sentence) => (
          <li
            className="flex flex-wrap items-start justify-between gap-3 p-3"
            key={sentence.id}
          >
            <div className="grid gap-0.5">
              <Stressed className="font-headword" text={sentence.ru} />
              <span className="text-muted-foreground text-sm">
                {sentence.en}
              </span>
              <span className="text-muted-foreground text-xs">
                {sentence.sourceId}
                {sentence.author ? ` · ${sentence.author}` : ""}
                {sentence.wordId ? (
                  <>
                    {" · "}
                    <Link
                      className="hover:underline"
                      params={{ id: String(sentence.wordId) }}
                      to="/admin/words/$id"
                    >
                      edit on its word
                    </Link>
                  </>
                ) : null}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ReviewBadge review={sentence.review} />
              <ReviewButtons
                disabled={review.isPending}
                onReview={(state) =>
                  review.mutate({
                    ids: [sentence.id],
                    review: state,
                    target: "sentence",
                  })
                }
                review={sentence.review}
              />
            </div>
          </li>
        ))}
      </ul>
      {data ? (
        <Pager
          onPage={(next) =>
            navigate({ search: (prev) => ({ ...prev, page: next }) })
          }
          page={page}
          pageSize={PAGE_SIZE}
          total={data.total}
        />
      ) : null}
    </AdminShell>
  );
}
