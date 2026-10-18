import { reasonLabel } from "@rooted-ru/client/words/report";
import { Button } from "@rooted-ru/ui/components/button";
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
import { adminErrorText, Pager, Select } from "@/components/admin/bits";
import { orpc } from "@/utils/orpc";

const PAGE_SIZE = 50;
const STATUSES = ["open", "fixed", "dismissed"] as const;

export const Route = createFileRoute("/_auth/admin/reports")({
  component: Reports,
  validateSearch: z.object({
    page: z.number().int().min(0).optional(),
    status: z.enum(STATUSES).optional(),
  }),
});

const when = (date: Date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Learners' "Report a problem" queue: fix the word, then close the report. */
function Reports() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const page = search.page ?? 0;
  const status = search.status ?? "open";
  const { data } = useQuery({
    ...orpc.admin.reports.list.queryOptions({
      input: { page, pageSize: PAGE_SIZE, status },
    }),
    placeholderData: keepPreviousData,
  });
  const resolve = useMutation(
    orpc.admin.reports.resolve.mutationOptions({
      onError: (error) => {
        toast.error(adminErrorText(error));
      },
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.admin.key() }),
    })
  );
  const rows = data?.rows ?? [];
  return (
    <AdminShell title="Reports">
      <Select
        aria-label="Status"
        className="w-48"
        onChange={(event) =>
          navigate({
            search: {
              status: event.target.value as (typeof STATUSES)[number],
            },
          })
        }
        value={status}
      >
        <option value="open">Open</option>
        <option value="fixed">Fixed</option>
        <option value="dismissed">Dismissed</option>
      </Select>
      {rows.length === 0 && data ? (
        <p className="text-muted-foreground text-sm">
          Nothing here. Learners’ reports show up as they come in.
        </p>
      ) : null}
      <ul className="bg-card divide-y rounded-lg border">
        {rows.map((report) => (
          <li
            className="flex flex-wrap items-start justify-between gap-3 p-3"
            key={report.id}
          >
            <div className="grid gap-0.5">
              <span className="flex items-baseline gap-2">
                <Link
                  className="hover:underline"
                  params={{ id: String(report.wordId) }}
                  to="/admin/words/$id"
                >
                  <Stressed
                    className="font-headword text-lg"
                    text={report.lemma}
                  />
                </Link>
                <span className="text-muted-foreground text-sm">
                  {report.gloss}
                </span>
              </span>
              <span className="text-sm">
                <span className="font-medium">
                  {reasonLabel(report.reason)}
                </span>
                {report.note ? ` · ${report.note}` : null}
              </span>
              <span className="text-muted-foreground text-xs">
                {when(report.createdAt)} · {report.reporter}
                {" · "}
                <Link
                  className="hover:underline"
                  params={{ slug: report.slug }}
                  target="_blank"
                  to="/words/$slug"
                >
                  learner view
                </Link>
              </span>
            </div>
            <div className="flex gap-2">
              {report.status === "open" ? (
                <>
                  <Button
                    disabled={resolve.isPending}
                    onClick={() =>
                      resolve.mutate({ id: report.id, status: "dismissed" })
                    }
                    size="sm"
                    variant="outline"
                  >
                    Dismiss
                  </Button>
                  <Button
                    disabled={resolve.isPending}
                    onClick={() =>
                      resolve.mutate({ id: report.id, status: "fixed" })
                    }
                    size="sm"
                  >
                    Mark fixed
                  </Button>
                </>
              ) : (
                <Button
                  disabled={resolve.isPending}
                  onClick={() =>
                    resolve.mutate({ id: report.id, status: "open" })
                  }
                  size="sm"
                  variant="outline"
                >
                  Reopen
                </Button>
              )}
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
