import { Button } from "@rooted-ru/ui/components/button";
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
import { toast } from "sonner";
import { z } from "zod";

import { AdminShell } from "@/components/admin/admin-shell";
import { Pager } from "@/components/admin/bits";
import { orpc } from "@/utils/orpc";

const PAGE_SIZE = 25;

export const Route = createFileRoute("/_auth/admin/drafts")({
  component: Drafts,
  validateSearch: z.object({
    page: z.number().int().min(0).optional(),
  }),
});

interface DraftRow {
  wordId: number;
  lemma: string;
  frequencyRank: number;
  examples: number;
  draft: { ru: string; en: string } | null;
}

const onError = (error: Error) => toast.error(error.message);

/** One draft: check the stress and the English, then accept or dismiss. */
function Draft({ row }: { row: DraftRow }) {
  const queryClient = useQueryClient();
  const [ru, setRu] = useState(row.draft?.ru ?? "");
  const [en, setEn] = useState(row.draft?.en ?? "");
  const onSuccess = () =>
    queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
  const accept = useMutation(
    orpc.admin.drafts.accept.mutationOptions({ onError, onSuccess })
  );
  const dismiss = useMutation(
    orpc.admin.drafts.dismiss.mutationOptions({ onError, onSuccess })
  );
  const busy = accept.isPending || dismiss.isPending;
  return (
    <li className="grid gap-2 p-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <Link
          className="font-headword text-lg hover:underline"
          params={{ id: String(row.wordId) }}
          to="/admin/words/$id"
        >
          <Stressed text={row.lemma} />
        </Link>
        <span className="text-muted-foreground text-xs">
          #{row.frequencyRank}
          {row.examples === 0
            ? " · no examples yet"
            : ` · ${row.examples} examples`}
        </span>
      </div>
      <Stressed className="font-headword text-[17px]" text={ru} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          aria-label={`Russian for ${row.lemma}`}
          lang="ru"
          onChange={(event) => setRu(event.target.value)}
          value={ru}
        />
        <Input
          aria-label={`English for ${row.lemma}`}
          onChange={(event) => setEn(event.target.value)}
          value={en}
        />
      </div>
      <div className="flex gap-2">
        <Button
          disabled={busy || !ru.trim() || !en.trim()}
          onClick={() => accept.mutate({ en, ru, wordId: row.wordId })}
          size="sm"
        >
          Accept
        </Button>
        <Button
          disabled={busy}
          onClick={() => dismiss.mutate({ wordId: row.wordId })}
          size="sm"
          variant="secondary"
        >
          Dismiss
        </Button>
      </div>
    </li>
  );
}

/**
 * Example sentences the AI drafted for words with missing or weak examples.
 * Nothing shows to learners until it's accepted here.
 */
function Drafts() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const page = search.page ?? 0;
  const { data } = useQuery({
    ...orpc.admin.drafts.list.queryOptions({
      input: { page, pageSize: PAGE_SIZE },
    }),
    placeholderData: keepPreviousData,
  });
  const items = data?.items ?? [];
  return (
    <AdminShell title="Draft sentences">
      <p className="text-muted-foreground text-sm">
        Check the stress marks (the line above each pair shows them) and the
        English. Words with no example come first.
      </p>
      {data && items.length === 0 ? (
        <p className="text-muted-foreground">No drafts waiting.</p>
      ) : (
        <ul className="bg-card divide-y rounded-lg border">
          {items.map((row) => (
            <Draft key={row.wordId} row={row} />
          ))}
        </ul>
      )}
      {data ? (
        <Pager
          onPage={(next) => navigate({ search: { page: next } })}
          page={page}
          pageSize={PAGE_SIZE}
          total={data.total}
        />
      ) : null}
    </AdminShell>
  );
}
