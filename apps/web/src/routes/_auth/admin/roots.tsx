import { Stressed } from "@rooted-ru/ui/components/stressed";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";

import { AdminShell } from "@/components/admin/admin-shell";
import {
  adminErrorText,
  Pager,
  ReviewButtons,
  Select,
} from "@/components/admin/bits";
import type { Review } from "@/components/admin/bits";
import { LoadNotice } from "@/components/load-notice";
import { orpc } from "@/utils/orpc";

const PAGE_SIZE = 20;

export const Route = createFileRoute("/_auth/admin/roots")({
  component: Roots,
  validateSearch: z.object({
    page: z.number().int().min(0).optional(),
    review: z.enum(["pending", "approved", "rejected"]).optional(),
  }),
});

/**
 * Root links, a root at a time: learners see a word's root family once its
 * link is approved. Judge the family together, then drop the odd one out.
 */
function Roots() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const page = search.page ?? 0;
  const state = search.review ?? "pending";
  const roots = useQuery({
    ...orpc.admin.rootLinks.list.queryOptions({
      input: { page, pageSize: PAGE_SIZE, review: state },
    }),
    placeholderData: keepPreviousData,
  });
  const options = {
    onError: (error: Error) => {
      toast.error(adminErrorText(error));
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: orpc.admin.key() }),
  };
  const one = useMutation(orpc.admin.rootLinks.review.mutationOptions(options));
  const all = useMutation(
    orpc.admin.rootLinks.reviewRoot.mutationOptions(options)
  );
  const busy = one.isPending || all.isPending;
  const items = roots.data?.items ?? [];

  return (
    <AdminShell title="Roots">
      <Select
        aria-label="Review state"
        className="w-48"
        onChange={(event) =>
          navigate({
            search: { review: event.target.value as Review },
          })
        }
        value={state}
      >
        <option value="pending">Pending</option>
        <option value="approved">Approved</option>
        <option value="rejected">Rejected</option>
      </Select>
      {roots.isError ? <LoadNotice compact query={roots} /> : null}
      {roots.data && items.length === 0 ? (
        <p className="text-muted-foreground">No root links here.</p>
      ) : null}
      <ul className="grid gap-3">
        {items.map((item) => (
          <li
            className="bg-card grid gap-3 rounded-lg border p-4"
            key={item.id}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="grid gap-0.5">
                <span className="font-headword text-xl">
                  {item.alternants.join(", ") || item.root}
                </span>
                <span className="text-muted-foreground text-sm">
                  {item.gloss ?? "No gloss"} · {item.words.length}{" "}
                  {item.words.length === 1 ? "word" : "words"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-sm">All</span>
                <ReviewButtons
                  disabled={busy}
                  onReview={(review) =>
                    all.mutate({ from: state, review, rootId: item.id })
                  }
                  review={state}
                />
              </div>
            </div>
            <ul className="divide-y border-t">
              {item.words.map((link) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 py-2"
                  key={link.wordId}
                >
                  <span className="grid">
                    <Link
                      className="hover:underline"
                      params={{ id: String(link.wordId) }}
                      to="/admin/words/$id"
                    >
                      <Stressed className="font-headword" text={link.lemma} />
                    </Link>
                    <span className="text-muted-foreground text-sm">
                      {link.gloss ?? "—"}
                      {link.wordReview === "approved"
                        ? ""
                        : ` · word ${link.wordReview}`}
                    </span>
                  </span>
                  <ReviewButtons
                    disabled={busy}
                    onReview={(review) =>
                      one.mutate({
                        review,
                        rootId: item.id,
                        wordId: link.wordId,
                      })
                    }
                    review={state}
                  />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {roots.data ? (
        <Pager
          onPage={(next) =>
            navigate({ search: (prev) => ({ ...prev, page: next }) })
          }
          page={page}
          pageSize={PAGE_SIZE}
          total={roots.data.total}
        />
      ) : null}
    </AdminShell>
  );
}
