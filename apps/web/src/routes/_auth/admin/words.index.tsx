import { PART_OF_SPEECH_LABELS, PARTS_OF_SPEECH } from "@rooted-ru/content";
import { Button } from "@rooted-ru/ui/components/button";
import { Checkbox } from "@rooted-ru/ui/components/checkbox";
import { Input } from "@rooted-ru/ui/components/input";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { AdminShell } from "@/components/admin/admin-shell";
import {
  Pager,
  ReviewBadge,
  ReviewButtons,
  Select,
  tableClass,
  tdClass,
  thClass,
} from "@/components/admin/bits";
import type { Review } from "@/components/admin/bits";
import { orpc } from "@/utils/orpc";

const PAGE_SIZE = 50;

const searchSchema = z.object({
  held: z.boolean().optional(),
  page: z.number().int().min(0).optional(),
  pos: z.enum(PARTS_OF_SPEECH).optional(),
  query: z.string().optional(),
  review: z.enum(["pending", "approved", "rejected"]).optional(),
});
type WordSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_auth/admin/words/")({
  component: Words,
  validateSearch: searchSchema,
});

function heldValue(held: boolean | undefined) {
  if (held === undefined) {
    return "";
  }
  return held ? "held" : "clear";
}

function Filters({ search }: { search: WordSearch }) {
  const navigate = useNavigate({ from: Route.fullPath });
  const [query, setQuery] = useState(search.query ?? "");
  const set = (patch: Partial<WordSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch, page: undefined }) });
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void set({ query: query.trim() || undefined });
      }}
    >
      <Input
        aria-label="Search words"
        className="h-9 w-64"
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Russian, translit or English"
        value={query}
      />
      <Select
        aria-label="Review state"
        onChange={(event) =>
          set({
            review: (event.target.value || undefined) as Review | undefined,
          })
        }
        value={search.review ?? ""}
      >
        <option value="">Any state</option>
        <option value="pending">Pending</option>
        <option value="approved">Approved</option>
        <option value="rejected">Rejected</option>
      </Select>
      <Select
        aria-label="Part of speech"
        onChange={(event) =>
          set({ pos: (event.target.value || undefined) as WordSearch["pos"] })
        }
        value={search.pos ?? ""}
      >
        <option value="">Any part of speech</option>
        {PARTS_OF_SPEECH.map((pos) => (
          <option key={pos} value={pos}>
            {PART_OF_SPEECH_LABELS[pos]}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Held by the seed"
        onChange={(event) => {
          const { value } = event.target;
          set({ held: value === "" ? undefined : value === "held" });
        }}
        value={heldValue(search.held)}
      >
        <option value="">Held or not</option>
        <option value="held">Held by the seed</option>
        <option value="clear">Not held</option>
      </Select>
      <Button size="sm" type="submit" variant="outline">
        Search
      </Button>
    </form>
  );
}

function Words() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const page = search.page ?? 0;
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  // A selection belongs to the rows on screen: a new filter or page clears
  // it, so a bulk action never reaches rows the admin can't see.
  const view = JSON.stringify({ ...search, page });
  const [selectedIn, setSelectedIn] = useState(view);
  if (selectedIn !== view) {
    setSelectedIn(view);
    setSelected(new Set());
  }
  const { data } = useQuery({
    ...orpc.admin.words.list.queryOptions({
      input: { ...search, page, pageSize: PAGE_SIZE },
    }),
    placeholderData: keepPreviousData,
  });
  const review = useMutation(
    orpc.admin.review.mutationOptions({
      onSuccess: async () => {
        setSelected(new Set());
        await queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
      },
    })
  );
  const items = data?.items ?? [];
  const allSelected =
    items.length > 0 && items.every((w) => selected.has(w.id));

  const toggle = (id: number, on: boolean) => {
    const next = new Set(selected);
    if (on) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setSelected(next);
  };

  return (
    <AdminShell
      actions={
        selected.size > 0 ? (
          <>
            <span className="text-muted-foreground self-center text-sm">
              {selected.size} selected
            </span>
            <ReviewButtons
              disabled={review.isPending}
              onReview={(state) =>
                review.mutate({
                  ids: [...selected],
                  review: state,
                  target: "word",
                })
              }
            />
          </>
        ) : null
      }
      title="Words"
    >
      <Filters key={search.query} search={search} />
      <div className="bg-card overflow-x-auto rounded-lg border">
        <table className={tableClass}>
          <thead className="border-b">
            <tr>
              <th className={thClass}>
                <Checkbox
                  aria-label="Select all on this page"
                  checked={allSelected}
                  onCheckedChange={(on) =>
                    setSelected(
                      on ? new Set(items.map((w) => w.id)) : new Set()
                    )
                  }
                />
              </th>
              <th className={thClass}>Rank</th>
              <th className={thClass}>Word</th>
              <th className={thClass}>Meaning</th>
              <th className={thClass}>State</th>
              <th className={thClass}>Held</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((item) => (
              <tr className="hover:bg-muted/50" key={item.id}>
                <td className={tdClass}>
                  <Checkbox
                    aria-label={`Select ${item.slug}`}
                    checked={selected.has(item.id)}
                    onCheckedChange={(on) => toggle(item.id, on)}
                  />
                </td>
                <td className={`${tdClass} text-muted-foreground tabular-nums`}>
                  {item.frequencyRank}
                </td>
                <td className={tdClass}>
                  <Link
                    className="font-headword text-base hover:underline"
                    params={{ id: String(item.id) }}
                    to="/admin/words/$id"
                  >
                    <Stressed text={item.lemma} />
                  </Link>
                  <span className="text-muted-foreground ml-2 text-xs">
                    {PART_OF_SPEECH_LABELS[item.pos]}
                  </span>
                </td>
                <td className={`${tdClass} max-w-xs truncate`}>{item.gloss}</td>
                <td className={tdClass}>
                  <ReviewBadge review={item.review} />
                  {item.editedAt ? (
                    <span className="text-muted-foreground ml-2 text-xs">
                      edited
                    </span>
                  ) : null}
                </td>
                <td className={`${tdClass} text-muted-foreground text-xs`}>
                  {item.heldReason}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && items.length === 0 ? (
          <p className="text-muted-foreground p-6 text-center text-sm">
            No words match.
          </p>
        ) : null}
      </div>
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
