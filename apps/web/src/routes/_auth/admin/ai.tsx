import { Button } from "@rooted-ru/ui/components/button";
import { Checkbox } from "@rooted-ru/ui/components/checkbox";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { AdminShell } from "@/components/admin/admin-shell";
import { FLAG_LABELS } from "@/components/admin/ai-section";
import {
  Pager,
  Select,
  tableClass,
  tdClass,
  thClass,
} from "@/components/admin/bits";
import { orpc } from "@/utils/orpc";

const PAGE_SIZE = 50;
const FLAG_STATUSES = ["open", "fixed", "dismissed"] as const;
/** The server's triage order (packages/api/src/ai/flags.ts). */
const FLAG_KINDS = [
  "stress",
  "gender",
  "aspect",
  "homograph",
  "refused",
  "sense",
  "other",
] as const;

export const Route = createFileRoute("/_auth/admin/ai")({
  component: AiPipeline,
  validateSearch: z.object({
    flags: z.enum(FLAG_STATUSES).optional(),
    kind: z.enum(FLAG_KINDS).optional(),
    page: z.number().int().min(0).optional(),
  }),
});

const usd = (value: number) =>
  value < 0.01 && value > 0 ? "under $0.01" : `$${value.toFixed(2)}`;

const when = (date: Date) =>
  date.toLocaleString("en-GB", {
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
  });

const onError = (error: Error) => {
  toast.error(error.message);
};

const rank = (value: string) => Math.max(0, Math.floor(Number(value) || 0));

/** A button that asks once more before it acts: runs cost money, undo is wide. */
function ConfirmButton({
  children,
  confirmLabel,
  disabled,
  onConfirm,
  size,
  variant,
}: {
  children: ReactNode;
  confirmLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
  size?: "sm";
  variant?: "outline";
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button
        disabled={disabled}
        onClick={() => setAsking(true)}
        size={size}
        variant={variant}
      >
        {children}
      </Button>
    );
  }
  return (
    <span className="inline-flex flex-wrap justify-end gap-2">
      <Button onClick={() => setAsking(false)} size={size} variant="ghost">
        Keep
      </Button>
      <Button
        disabled={disabled}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
        size={size}
      >
        {confirmLabel}
      </Button>
    </span>
  );
}

/**
 * The AI pipeline (plan M9): estimate and start enrichment runs, watch them,
 * undo them, and work through what the AI flagged.
 */
function AiPipeline() {
  return (
    <AdminShell title="AI pipeline">
      <p className="text-muted-foreground max-w-prose text-sm">
        A text run tidies glosses into short learner glosses, picks each word’s
        card sentence, hides bad examples and writes usage notes. Its changes go
        live straight away and can be undone per word or per run. Stress,
        gender, aspect and missing meanings are only flagged below, never
        changed. An audio run records each headword and its card sentence.
      </p>
      <NewRun />
      <NewAudioRun />
      <Runs />
      <Flags />
    </AdminShell>
  );
}

interface Scope {
  fromRank: number;
  toRank: number;
  onlyNew: boolean;
}

function useScope(toRank: number) {
  const [scope, setScope] = useState<Scope>({
    fromRank: 1,
    onlyNew: true,
    toRank,
  });
  const valid = scope.fromRank >= 1 && scope.toRank >= scope.fromRank;
  return { scope, setScope, valid };
}

/** The rank range a run covers, and whether to skip words already done. */
function ScopeFields({
  id,
  onChange,
  scope,
  skipLabel,
  valid,
}: {
  id: string;
  scope: Scope;
  onChange: (next: Scope) => void;
  skipLabel: string;
  valid: boolean;
}) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <div className="grid gap-1">
          <Label htmlFor={`${id}-from`}>From rank</Label>
          <Input
            className="w-28"
            id={`${id}-from`}
            inputMode="numeric"
            min={1}
            onChange={(e) =>
              onChange({ ...scope, fromRank: rank(e.target.value) })
            }
            type="number"
            value={scope.fromRank}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`${id}-to`}>To rank</Label>
          <Input
            className="w-28"
            id={`${id}-to`}
            inputMode="numeric"
            min={1}
            onChange={(e) =>
              onChange({ ...scope, toRank: rank(e.target.value) })
            }
            type="number"
            value={scope.toRank}
          />
        </div>
        <Label className="flex h-9 items-center gap-2 font-normal">
          <Checkbox
            checked={scope.onlyNew}
            onCheckedChange={(on) =>
              onChange({ ...scope, onlyNew: on === true })
            }
          />
          {skipLabel}
        </Label>
      </div>
      {valid ? null : (
        <p className="text-destructive text-sm">
          The range has to start at 1 or more and end after it starts.
        </p>
      )}
    </>
  );
}

function useStart() {
  const queryClient = useQueryClient();
  return {
    onError,
    onSuccess: () => {
      toast.success("Run started");
      return queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
    },
  };
}

function NewRun() {
  const { scope, setScope, valid } = useScope(500);
  const { data: estimate } = useQuery({
    ...orpc.admin.ai.estimate.queryOptions({ input: scope }),
    enabled: valid,
    placeholderData: keepPreviousData,
  });
  const start = useMutation(
    orpc.admin.ai.runs.start.mutationOptions(useStart())
  );
  return (
    <section className="bg-card grid gap-4 rounded-lg border p-4">
      <h2 className="text-sm font-medium">New text run</h2>
      <ScopeFields
        id="text"
        onChange={setScope}
        scope={scope}
        skipLabel="Skip words the AI has already done"
        valid={valid}
      />
      {valid && estimate ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            <span className="font-medium">
              {estimate.words.toLocaleString("en-GB")} words
            </span>
            {estimate.capped ? " (the most one run takes)" : ""} · about{" "}
            <span className="font-medium">{usd(estimate.estimateUsd)}</span>{" "}
            <span className="text-muted-foreground">
              with {estimate.model ?? "no model"},{" "}
              {estimate.basis === "history"
                ? "from past runs"
                : "a first guess until a run finishes"}
            </span>
          </p>
          <ConfirmButton
            confirmLabel={`Start: ${estimate.words} words, about ${usd(estimate.estimateUsd)}`}
            disabled={
              !estimate.configured || estimate.words === 0 || start.isPending
            }
            onConfirm={() => start.mutate(scope)}
          >
            Start run
          </ConfirmButton>
        </div>
      ) : null}
      {estimate && !estimate.configured ? (
        <p className="text-muted-foreground text-sm">
          This stage has no key for its AI model (ANTHROPIC_API_KEY or
          DEEPSEEK_API_KEY), so runs can’t start.
        </p>
      ) : null}
    </section>
  );
}

/** Headword and card-sentence recordings (plan M9). Off until a voice is set up. */
function NewAudioRun() {
  const { scope, setScope, valid } = useScope(100);
  const { data: estimate } = useQuery({
    ...orpc.admin.ai.audio.estimate.queryOptions({ input: scope }),
    enabled: valid,
    placeholderData: keepPreviousData,
  });
  const start = useMutation(
    orpc.admin.ai.audio.start.mutationOptions(useStart())
  );
  return (
    <section className="bg-card grid gap-4 rounded-lg border p-4">
      <h2 className="text-sm font-medium">New audio run</h2>
      {estimate && !estimate.configured ? (
        <p className="text-muted-foreground max-w-prose text-sm">
          No voice is set up on this stage, so nothing can be recorded. Set
          TTS_PROVIDER (google or replicate) and that provider’s key in the
          stage file, then deploy.
        </p>
      ) : (
        <ScopeFields
          id="audio"
          onChange={setScope}
          scope={scope}
          skipLabel="Skip words already recorded in this voice"
          valid={valid}
        />
      )}
      {valid && estimate?.configured ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            <span className="font-medium">
              {estimate.clips.toLocaleString("en-GB")} clips
            </span>{" "}
            for {estimate.words.toLocaleString("en-GB")} words, about{" "}
            {estimate.minutes} min of speech · about{" "}
            <span className="font-medium">{usd(estimate.estimateUsd)}</span>{" "}
            <span className="text-muted-foreground">with {estimate.voice}</span>
          </p>
          <ConfirmButton
            confirmLabel={`Record ${estimate.clips} clips, about ${usd(estimate.estimateUsd)}`}
            disabled={estimate.clips === 0 || start.isPending}
            onConfirm={() => start.mutate(scope)}
          >
            Start run
          </ConfirmButton>
        </div>
      ) : null}
    </section>
  );
}

const STATUS_LABELS: Record<string, string> = {
  cancelled: "Cancelled",
  complete: "Done",
  errored: "Failed",
  running: "Running",
};

function Runs() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    ...orpc.admin.ai.runs.list.queryOptions({
      input: { page: 0, pageSize: 20 },
    }),
    refetchInterval: (query) =>
      query.state.data?.rows.some((run) => run.status === "running")
        ? 5000
        : false,
  });
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
  const cancel = useMutation(
    orpc.admin.ai.runs.cancel.mutationOptions({
      onError,
      onSuccess: invalidate,
    })
  );
  const undo = useMutation(
    orpc.admin.ai.runs.undo.mutationOptions({
      onError,
      onSuccess: () => {
        toast.success("Run undone");
        return invalidate();
      },
    })
  );
  const replay = useMutation(
    orpc.admin.ai.runs.replay.mutationOptions({
      onError,
      onSuccess: () => {
        toast.success("Run applied again");
        return invalidate();
      },
    })
  );
  const rows = data?.rows ?? [];
  if (data && rows.length === 0) {
    return null;
  }
  return (
    <section className="grid gap-2">
      <h2 className="text-sm font-medium">Runs</h2>
      <div className="bg-card overflow-x-auto rounded-lg border">
        <table className={tableClass}>
          <thead>
            <tr className="border-b">
              <th className={thClass}>Run</th>
              <th className={thClass}>Ranks</th>
              <th className={thClass}>Progress</th>
              <th className={thClass}>Cost</th>
              <th className={thClass}>Status</th>
              <th className={thClass}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((run) => (
              <tr key={run.id}>
                <td className={tdClass}>
                  <span className="font-medium">
                    #{run.id} {run.kind === "audio" ? "audio" : "text"}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    {when(run.createdAt)} · {run.model}
                  </span>
                </td>
                <td className={tdClass}>
                  {run.scope.fromRank}–{run.scope.toRank}
                </td>
                <td className={tdClass}>
                  {run.applied} / {run.words}
                  {run.failed > 0 ? (
                    <span className="text-muted-foreground block text-xs">
                      {run.failed} failed
                    </span>
                  ) : null}
                </td>
                <td className={tdClass}>
                  {usd(run.costUsd)}
                  <span className="text-muted-foreground block text-xs">
                    est. {usd(run.estimateUsd)}
                  </span>
                </td>
                <td className={tdClass}>
                  {run.revertedAt ? "Undone" : STATUS_LABELS[run.status]}
                  {run.error ? (
                    <span className="text-destructive block max-w-60 truncate text-xs">
                      {run.error}
                    </span>
                  ) : null}
                </td>
                <td className={`${tdClass} text-right`}>
                  <span className="inline-flex flex-wrap justify-end gap-2">
                    {run.status === "running" ? (
                      <Button
                        disabled={cancel.isPending}
                        onClick={() => cancel.mutate({ id: run.id })}
                        size="sm"
                        variant="outline"
                      >
                        Cancel
                      </Button>
                    ) : null}
                    {run.kind === "enrich" && run.status !== "running" ? (
                      <ConfirmButton
                        confirmLabel="Apply its answers again"
                        disabled={replay.isPending}
                        onConfirm={() => replay.mutate({ id: run.id })}
                        size="sm"
                        variant="outline"
                      >
                        {replay.isPending && replay.variables?.id === run.id
                          ? "Replaying…"
                          : "Replay"}
                      </ConfirmButton>
                    ) : null}
                    {run.status !== "running" && !run.revertedAt ? (
                      <ConfirmButton
                        confirmLabel="Undo every change"
                        disabled={undo.isPending}
                        onConfirm={() => undo.mutate({ id: run.id })}
                        size="sm"
                        variant="outline"
                      >
                        Undo
                      </ConfirmButton>
                    ) : null}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Flags() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const page = search.page ?? 0;
  const status = search.flags ?? "open";
  const { kind } = search;
  const { data } = useQuery({
    ...orpc.admin.ai.flags.list.queryOptions({
      input: { kind, page, pageSize: PAGE_SIZE, status },
    }),
    placeholderData: keepPreviousData,
  });
  const resolve = useMutation(
    orpc.admin.ai.flags.resolve.mutationOptions({
      onError,
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.admin.key() }),
    })
  );
  const rows = data?.rows ?? [];
  const counts = new Map(data?.kinds.map((row) => [row.kind, row.total]));
  const all = data?.kinds.reduce((sum, row) => sum + row.total, 0);
  return (
    <section className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium">
          Flags{data ? ` (${data.total})` : ""}
        </h2>
        <div className="flex gap-2">
          <Select
            aria-label="Flag kind"
            className="w-48"
            onChange={(event) =>
              navigate({
                search: (prev) => ({
                  ...prev,
                  kind: (event.target.value || undefined) as
                    | (typeof FLAG_KINDS)[number]
                    | undefined,
                  page: undefined,
                }),
              })
            }
            value={kind ?? ""}
          >
            <option value="">
              All kinds{all === undefined ? "" : ` (${all})`}
            </option>
            {FLAG_KINDS.map((option) => (
              <option key={option} value={option}>
                {FLAG_LABELS[option]} ({counts.get(option) ?? 0})
              </option>
            ))}
          </Select>
          <Select
            aria-label="Flag status"
            className="w-40"
            onChange={(event) =>
              navigate({
                search: (prev) => ({
                  ...prev,
                  flags: event.target.value as (typeof FLAG_STATUSES)[number],
                  page: undefined,
                }),
              })
            }
            value={status}
          >
            <option value="open">Open</option>
            <option value="fixed">Fixed</option>
            <option value="dismissed">Dismissed</option>
          </Select>
        </div>
      </div>
      {rows.length === 0 && data ? (
        <p className="text-muted-foreground text-sm">
          Nothing here. Likely errors the AI finds show up as runs go.
        </p>
      ) : null}
      {rows.length > 0 ? (
        <ul className="bg-card divide-y rounded-lg border">
          {rows.map((flag) => (
            <li
              className="flex flex-wrap items-start justify-between gap-3 p-3"
              key={flag.id}
            >
              <div className="grid gap-0.5">
                <span className="flex items-baseline gap-2">
                  <Link
                    className="hover:underline"
                    params={{ id: String(flag.wordId) }}
                    to="/admin/words/$id"
                  >
                    <Stressed
                      className="font-headword text-lg"
                      text={flag.lemma}
                    />
                  </Link>
                  <span className="text-muted-foreground text-sm">
                    {flag.gloss}
                  </span>
                </span>
                <span className="text-sm">
                  <span className="font-medium">
                    {FLAG_LABELS[flag.kind] ?? flag.kind}:
                  </span>{" "}
                  {flag.note}
                </span>
              </div>
              <div className="flex gap-2">
                {flag.status === "open" ? (
                  <>
                    <Button
                      disabled={resolve.isPending}
                      onClick={() =>
                        resolve.mutate({ id: flag.id, status: "dismissed" })
                      }
                      size="sm"
                      variant="outline"
                    >
                      Dismiss
                    </Button>
                    <Button
                      disabled={resolve.isPending}
                      onClick={() =>
                        resolve.mutate({ id: flag.id, status: "fixed" })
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
                      resolve.mutate({ id: flag.id, status: "open" })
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
      ) : null}
      {data && data.total > PAGE_SIZE ? (
        <Pager
          onPage={(next) =>
            navigate({ search: (prev) => ({ ...prev, page: next }) })
          }
          page={page}
          pageSize={PAGE_SIZE}
          total={data.total}
        />
      ) : null}
    </section>
  );
}
