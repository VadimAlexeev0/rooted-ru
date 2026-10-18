import type { ApiOutputs } from "@rooted-ru/client/api";
import { Button } from "@rooted-ru/ui/components/button";
import { Checkbox } from "@rooted-ru/ui/components/checkbox";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { Textarea } from "@rooted-ru/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import {
  adminErrorText,
  ReviewBadge,
  ReviewButtons,
  Select,
  moveItem,
} from "@/components/admin/bits";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/admin/collections/$id")({
  component: CollectionEditor,
});

type AdminCollection = ApiOutputs["admin"]["collections"]["get"];
type SetWord = AdminCollection["words"][number];

const onError = (error: Error) => {
  toast.error(adminErrorText(error));
};

function DetailsForm({ set }: { set: AdminCollection }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    description: set.description ?? "",
    kind: set.kind,
    slug: set.slug,
    starter: set.starter,
    title: set.title,
  });
  const update = useMutation(
    orpc.admin.collections.update.mutationOptions({
      onError,
      onSuccess: async () => {
        toast.success("Saved");
        await queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
      },
    })
  );
  return (
    <form
      className="bg-card grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate({
          id: set.id,
          patch: { ...form, description: form.description.trim() || null },
        });
      }}
    >
      <div className="grid gap-1">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          value={form.title}
        />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="slug">Slug</Label>
        <Input
          id="slug"
          onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
          value={form.slug}
        />
      </div>
      <div className="grid gap-1 sm:col-span-2">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          onChange={(e) =>
            setForm((f) => ({ ...f, description: e.target.value }))
          }
          value={form.description}
        />
      </div>
      <div className="flex items-center gap-4">
        <Select
          aria-label="Kind"
          onChange={(e) =>
            setForm((f) => ({
              ...f,
              kind: e.target.value as AdminCollection["kind"],
            }))
          }
          value={form.kind}
        >
          <option value="theme">Theme</option>
          <option value="situation">Situation</option>
        </Select>
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox
            checked={form.starter}
            onCheckedChange={(starter) => setForm((f) => ({ ...f, starter }))}
          />
          Starter (free)
        </Label>
      </div>
      <div className="sm:col-span-2">
        <Button disabled={update.isPending} size="sm" type="submit">
          Save details
        </Button>
      </div>
    </form>
  );
}

/** Find a word to add: the editor's search covers every review state. */
function AddWord({ onAdd }: { onAdd: (word: SetWord) => void }) {
  const [query, setQuery] = useState("");
  const { data } = useQuery({
    ...orpc.admin.words.list.queryOptions({
      input: { page: 0, pageSize: 8, query },
    }),
    enabled: query.trim().length > 0,
  });
  return (
    <div className="grid gap-2">
      <Input
        aria-label="Add a word"
        className="h-9 max-w-sm"
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Add a word: Russian, translit or English"
        value={query}
      />
      {query.trim() && data ? (
        <ul className="bg-card max-w-sm divide-y rounded-lg border">
          {data.items.map((word) => (
            <li key={word.id}>
              <button
                className="hover:bg-muted flex w-full items-baseline gap-2 px-3 py-2 text-left"
                onClick={() => {
                  onAdd(word);
                  setQuery("");
                }}
                type="button"
              >
                <Stressed className="font-headword" text={word.lemma} />
                <span className="text-muted-foreground truncate text-sm">
                  {word.gloss}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function WordsEditor({ set }: { set: AdminCollection }) {
  const queryClient = useQueryClient();
  const [words, setWords] = useState(set.words);
  const [dirty, setDirty] = useState(false);
  const [dragging, setDragging] = useState<number | null>(null);
  const save = useMutation(
    orpc.admin.collections.setWords.mutationOptions({
      onError,
      onSuccess: async () => {
        setDirty(false);
        toast.success("Words saved");
        await queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
      },
    })
  );
  const change = (next: SetWord[]) => {
    setWords(next);
    setDirty(true);
  };

  return (
    <section className="bg-card grid gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">Words ({words.length})</h2>
        <Button
          disabled={!dirty || save.isPending}
          onClick={() =>
            save.mutate({ id: set.id, wordIds: words.map((w) => w.id) })
          }
          size="sm"
        >
          Save words
        </Button>
      </div>
      <AddWord
        onAdd={(word) => {
          if (!words.some((w) => w.id === word.id)) {
            change([...words, word]);
          }
        }}
      />
      <ol className="divide-y">
        {words.map((word, index) => (
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dragging is a mouse shortcut; the arrow buttons reorder by keyboard
          <li
            className="flex items-center gap-3 py-1.5 data-[dragging=true]:opacity-50"
            data-dragging={dragging === index}
            draggable
            key={word.id}
            onDragEnd={() => setDragging(null)}
            onDragOver={(event) => {
              event.preventDefault();
              if (dragging !== null && dragging !== index) {
                change(moveItem(words, dragging, index));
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
            <Stressed className="font-headword" text={word.lemma} />
            <span className="text-muted-foreground flex-1 truncate text-sm">
              {word.gloss}
            </span>
            <ReviewBadge review={word.review} />
            <Button
              aria-label="Move up"
              disabled={index === 0}
              onClick={() => change(moveItem(words, index, index - 1))}
              size="icon-sm"
              variant="ghost"
            >
              <ArrowUp />
            </Button>
            <Button
              aria-label="Move down"
              disabled={index === words.length - 1}
              onClick={() => change(moveItem(words, index, index + 1))}
              size="icon-sm"
              variant="ghost"
            >
              <ArrowDown />
            </Button>
            <Button
              aria-label="Remove"
              onClick={() => change(words.filter((w) => w.id !== word.id))}
              size="icon-sm"
              variant="ghost"
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function CollectionEditor() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const { data: set, error } = useQuery(
    orpc.admin.collections.get.queryOptions({ input: { id: Number(id) } })
  );
  const review = useMutation(
    orpc.admin.review.mutationOptions({
      onError,
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.admin.key() }),
    })
  );
  if (error) {
    return (
      <AdminShell title="Set">
        <p className="text-muted-foreground">{adminErrorText(error)}</p>
      </AdminShell>
    );
  }
  if (!set) {
    return <AdminShell title="Set">{null}</AdminShell>;
  }
  const version = set.updatedAt.valueOf();
  return (
    <AdminShell
      actions={
        <>
          <ReviewBadge review={set.review} />
          <ReviewButtons
            disabled={review.isPending}
            onReview={(state) =>
              review.mutate({
                ids: [set.id],
                review: state,
                target: "collection",
              })
            }
            review={set.review}
          />
        </>
      }
      title={set.title}
    >
      <DetailsForm key={`details-${version}`} set={set} />
      <WordsEditor key={`words-${version}`} set={set} />
    </AdminShell>
  );
}
