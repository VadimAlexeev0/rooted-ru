import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { ReviewBadge, Select, moveItem } from "@/components/admin/bits";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/admin/collections/")({
  component: Collections,
});

const slugify = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");

/**
 * Builds sets from the AI's themes and situations: new ones arrive pending,
 * and sets an editor changed since the last build are left alone.
 */
function BuildFromAi() {
  const queryClient = useQueryClient();
  const build = useMutation(
    orpc.admin.collections.buildFromAi.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async ({ created, kept, updated }) => {
        await queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
        toast.success(
          `${created.length} new (pending review), ${updated.length} rebuilt, ${kept.length} kept as edited`
        );
      },
    })
  );
  return (
    <Button
      disabled={build.isPending}
      onClick={() => {
        // oxlint-disable-next-line no-alert -- a plain confirm suits the admin
        const ok = window.confirm(
          "Build Explore sets from the AI's themes and situations? Sets you haven't edited since the last build get their words replaced."
        );
        if (ok) {
          build.mutate({});
        }
      }}
      size="sm"
      variant="secondary"
    >
      {build.isPending ? "Building…" : "Build sets from AI themes"}
    </Button>
  );
}

function CreateForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"theme" | "situation">("theme");
  const create = useMutation(
    orpc.admin.collections.create.mutationOptions({
      onError: (error) => {
        toast.error(
          error.message === "slug-taken" ? "That name is taken" : error.message
        );
      },
      onSuccess: async (created) => {
        await queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
        if (created) {
          await navigate({
            params: { id: String(created.id) },
            to: "/admin/collections/$id",
          });
        }
      },
    })
  );
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate({ kind, slug: slugify(title), title: title.trim() });
      }}
    >
      <Input
        aria-label="New set title"
        className="h-9 w-64"
        onChange={(event) => setTitle(event.target.value)}
        placeholder="New set title"
        value={title}
      />
      <Select
        aria-label="Kind"
        onChange={(event) =>
          setKind(event.target.value as "theme" | "situation")
        }
        value={kind}
      >
        <option value="theme">Theme</option>
        <option value="situation">Situation</option>
      </Select>
      <Button
        disabled={!slugify(title) || create.isPending}
        size="sm"
        type="submit"
      >
        Create set
      </Button>
    </form>
  );
}

/** Explore sets in learner order; drag (or use the arrows) to reorder. */
function Collections() {
  const queryClient = useQueryClient();
  const { data } = useQuery(orpc.admin.collections.list.queryOptions());
  const [order, setOrder] = useState<number[] | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const reorder = useMutation(
    orpc.admin.collections.reorder.mutationOptions({
      onSuccess: async () => {
        setOrder(null);
        await queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
      },
    })
  );
  const byId = new Map((data ?? []).map((set) => [set.id, set]));
  const ids = order ?? (data ?? []).map((set) => set.id);
  const move = (from: number, to: number) => setOrder(moveItem(ids, from, to));

  return (
    <AdminShell
      actions={
        order ? (
          <>
            <Button onClick={() => setOrder(null)} size="sm" variant="ghost">
              Discard order
            </Button>
            <Button
              disabled={reorder.isPending}
              onClick={() => reorder.mutate({ ids })}
              size="sm"
            >
              Save order
            </Button>
          </>
        ) : null
      }
      title="Sets"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CreateForm />
        <BuildFromAi />
      </div>
      <ol className="bg-card divide-y rounded-lg border">
        {ids.map((id, index) => {
          const set = byId.get(id);
          if (!set) {
            return null;
          }
          return (
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dragging is a mouse shortcut; the arrow buttons reorder by keyboard
            <li
              className="flex items-center gap-3 px-3 py-2 data-[dragging=true]:opacity-50"
              data-dragging={dragging === index}
              draggable
              key={id}
              onDragEnd={() => setDragging(null)}
              onDragOver={(event) => {
                event.preventDefault();
                if (dragging !== null && dragging !== index) {
                  move(dragging, index);
                  setDragging(index);
                }
              }}
              onDragStart={() => setDragging(index)}
            >
              <GripVertical
                aria-hidden
                className="text-muted-foreground size-4 cursor-grab"
              />
              <span className="text-muted-foreground w-6 text-right text-sm tabular-nums">
                {index + 1}
              </span>
              <Link
                className="flex-1 font-medium hover:underline"
                params={{ id: String(id) }}
                to="/admin/collections/$id"
              >
                {set.title}
              </Link>
              <span className="text-muted-foreground text-xs">
                {set.kind}
                {set.starter ? " · starter" : ""} · {set.wordCount} words
              </span>
              <ReviewBadge review={set.review} />
              <Button
                aria-label={`Move ${set.title} up`}
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
                size="icon-sm"
                variant="ghost"
              >
                <ArrowUp />
              </Button>
              <Button
                aria-label={`Move ${set.title} down`}
                disabled={index === ids.length - 1}
                onClick={() => move(index, index + 1)}
                size="icon-sm"
                variant="ghost"
              >
                <ArrowDown />
              </Button>
            </li>
          );
        })}
      </ol>
    </AdminShell>
  );
}
