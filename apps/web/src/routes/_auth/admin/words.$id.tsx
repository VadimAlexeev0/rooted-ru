import type { ApiOutputs } from "@rooted-ru/client/api";
import {
  ASPECTS,
  GENDERS,
  PART_OF_SPEECH_LABELS,
  PARTS_OF_SPEECH,
} from "@rooted-ru/content";
import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { Textarea } from "@rooted-ru/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { AiSection } from "@/components/admin/ai-section";
import {
  adminErrorText,
  ReviewBadge,
  ReviewButtons,
  Select,
  moveItem,
} from "@/components/admin/bits";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/admin/words/$id")({
  component: WordEditor,
});

type AdminWord = ApiOutputs["admin"]["words"]["get"];

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
}

const onError = (error: Error) => {
  toast.error(adminErrorText(error));
};

function Field({
  children,
  htmlFor,
  label,
}: {
  children: React.ReactNode;
  htmlFor: string;
  label: string;
}) {
  return (
    <div className="grid gap-1">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

const orNull = (value: string) => (value.trim() === "" ? null : value.trim());

/** Headword and grammar. Saving marks the word edited, so re-seeds skip it. */
function WordForm({ word }: { word: AdminWord }) {
  const invalidate = useInvalidate();
  const update = useMutation(
    orpc.admin.words.update.mutationOptions({
      onError,
      onSuccess: async () => {
        toast.success("Saved");
        await invalidate();
      },
    })
  );
  const [form, setForm] = useState({
    animate: word.animate === null ? "" : String(word.animate),
    aspect: word.aspect ?? "",
    gender: word.gender ?? "",
    heldReason: word.heldReason ?? "",
    ipa: word.ipa ?? "",
    lemma: word.lemma,
    pos: word.pos,
    translit: word.translit,
  });
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <form
      className="bg-card grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate({
          id: word.id,
          patch: {
            animate: form.animate === "" ? null : form.animate === "true",
            aspect: (orNull(form.aspect) as AdminWord["aspect"]) ?? null,
            gender: (orNull(form.gender) as AdminWord["gender"]) ?? null,
            heldReason: orNull(form.heldReason),
            ipa: orNull(form.ipa),
            lemma: form.lemma,
            pos: form.pos,
            translit: form.translit,
          },
        });
      }}
    >
      <Field htmlFor="lemma" label="Lemma (stress with U+0301)">
        <Input
          className="font-headword"
          id="lemma"
          onChange={(e) => set("lemma")(e.target.value)}
          value={form.lemma}
        />
      </Field>
      <Field htmlFor="translit" label="Transliteration">
        <Input
          id="translit"
          onChange={(e) => set("translit")(e.target.value)}
          value={form.translit}
        />
      </Field>
      <Field htmlFor="ipa" label="IPA">
        <Input
          id="ipa"
          onChange={(e) => set("ipa")(e.target.value)}
          value={form.ipa}
        />
      </Field>
      <Field htmlFor="pos" label="Part of speech">
        <Select
          id="pos"
          onChange={(e) => set("pos")(e.target.value)}
          value={form.pos}
        >
          {PARTS_OF_SPEECH.map((pos) => (
            <option key={pos} value={pos}>
              {PART_OF_SPEECH_LABELS[pos]}
            </option>
          ))}
        </Select>
      </Field>
      <Field htmlFor="gender" label="Gender">
        <Select
          id="gender"
          onChange={(e) => set("gender")(e.target.value)}
          value={form.gender}
        >
          <option value="">None</option>
          {GENDERS.map((gender) => (
            <option key={gender} value={gender}>
              {gender}
            </option>
          ))}
        </Select>
      </Field>
      <Field htmlFor="aspect" label="Aspect">
        <Select
          id="aspect"
          onChange={(e) => set("aspect")(e.target.value)}
          value={form.aspect}
        >
          <option value="">None</option>
          {ASPECTS.map((aspect) => (
            <option key={aspect} value={aspect}>
              {aspect}
            </option>
          ))}
        </Select>
      </Field>
      <Field htmlFor="animate" label="Animacy">
        <Select
          id="animate"
          onChange={(e) => set("animate")(e.target.value)}
          value={form.animate}
        >
          <option value="">Not set</option>
          <option value="true">Animate</option>
          <option value="false">Inanimate</option>
        </Select>
      </Field>
      <Field htmlFor="held" label="Held reason (blank shows it once approved)">
        <Input
          id="held"
          onChange={(e) => set("heldReason")(e.target.value)}
          value={form.heldReason}
        />
      </Field>
      <div className="sm:col-span-2 lg:col-span-4">
        <Button disabled={update.isPending} size="sm" type="submit">
          Save word
        </Button>
      </div>
    </form>
  );
}

interface SenseDraft {
  key: string;
  id?: number;
  gloss: string;
  labels: string;
}

/** Meanings in order. Learners see the first one on cards. */
function SensesEditor({ word }: { word: AdminWord }) {
  const invalidate = useInvalidate();
  const [senses, setSenses] = useState<SenseDraft[]>(() =>
    word.senses.map((sense) => ({
      gloss: sense.gloss,
      id: sense.id,
      key: String(sense.id),
      labels: sense.labels.join(", "),
    }))
  );
  const save = useMutation(
    orpc.admin.words.setSenses.mutationOptions({
      onError,
      onSuccess: async () => {
        toast.success("Meanings saved");
        await invalidate();
      },
    })
  );
  const edit = (index: number, patch: Partial<SenseDraft>) =>
    setSenses((prev) =>
      prev.map((sense, i) => (i === index ? { ...sense, ...patch } : sense))
    );

  return (
    <section className="bg-card grid gap-3 rounded-lg border p-4">
      <h2 className="text-sm font-medium">Meanings</h2>
      <ol className="grid gap-2">
        {senses.map((sense, index) => (
          <li className="flex flex-wrap items-center gap-2" key={sense.key}>
            <span className="text-muted-foreground w-5 text-right text-sm tabular-nums">
              {index + 1}
            </span>
            <Input
              aria-label={`Meaning ${index + 1}`}
              className="h-9 min-w-48 flex-1"
              onChange={(e) => edit(index, { gloss: e.target.value })}
              value={sense.gloss}
            />
            <Input
              aria-label={`Labels for meaning ${index + 1}`}
              className="h-9 w-44"
              onChange={(e) => edit(index, { labels: e.target.value })}
              placeholder="labels, comma separated"
              value={sense.labels}
            />
            <Button
              aria-label="Move up"
              disabled={index === 0}
              onClick={() =>
                setSenses((prev) => moveItem(prev, index, index - 1))
              }
              size="icon-sm"
              variant="ghost"
            >
              <ArrowUp />
            </Button>
            <Button
              aria-label="Move down"
              disabled={index === senses.length - 1}
              onClick={() =>
                setSenses((prev) => moveItem(prev, index, index + 1))
              }
              size="icon-sm"
              variant="ghost"
            >
              <ArrowDown />
            </Button>
            <Button
              aria-label="Remove"
              disabled={senses.length === 1}
              onClick={() =>
                setSenses((prev) => prev.filter((_, i) => i !== index))
              }
              size="icon-sm"
              variant="ghost"
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex gap-2">
        <Button
          onClick={() =>
            setSenses((prev) => [
              ...prev,
              { gloss: "", key: crypto.randomUUID(), labels: "" },
            ])
          }
          size="sm"
          variant="outline"
        >
          Add meaning
        </Button>
        <Button
          disabled={save.isPending || senses.some((s) => !s.gloss.trim())}
          onClick={() =>
            save.mutate({
              senses: senses.map((sense) => ({
                gloss: sense.gloss,
                id: sense.id,
                labels: sense.labels
                  .split(",")
                  .map((label) => label.trim())
                  .filter(Boolean),
              })),
              wordId: word.id,
            })
          }
          size="sm"
        >
          Save meanings
        </Button>
      </div>
    </section>
  );
}

function SentenceRow({
  sentence,
}: {
  sentence: AdminWord["sentences"][number];
}) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState(false);
  const [ru, setRu] = useState(sentence.ru);
  const [en, setEn] = useState(sentence.en);
  const review = useMutation(
    orpc.admin.review.mutationOptions({ onError, onSuccess: invalidate })
  );
  const update = useMutation(
    orpc.admin.sentences.update.mutationOptions({
      onError,
      onSuccess: async () => {
        setEditing(false);
        await invalidate();
      },
    })
  );
  return (
    <li className="grid gap-2 py-3">
      {editing ? (
        <div className="grid gap-2">
          <Textarea
            aria-label="Russian"
            onChange={(e) => setRu(e.target.value)}
            value={ru}
          />
          <Textarea
            aria-label="English"
            onChange={(e) => setEn(e.target.value)}
            value={en}
          />
          <div className="flex gap-2">
            <Button
              disabled={update.isPending}
              onClick={() => update.mutate({ en, id: sentence.id, ru })}
              size="sm"
            >
              Save
            </Button>
            <Button onClick={() => setEditing(false)} size="sm" variant="ghost">
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-0.5">
          <Stressed className="font-headword" text={sentence.ru} />
          <span className="text-muted-foreground text-sm">{sentence.en}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <ReviewBadge review={sentence.review} />
        <span className="text-muted-foreground text-xs">
          {sentence.sourceId}
          {sentence.author ? ` · ${sentence.author}` : ""}
        </span>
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
        {editing ? null : (
          <Button onClick={() => setEditing(true)} size="sm" variant="ghost">
            Edit
          </Button>
        )}
      </div>
    </li>
  );
}

function RootsSection({ word }: { word: AdminWord }) {
  const invalidate = useInvalidate();
  const link = useMutation(
    orpc.admin.rootLinks.review.mutationOptions({
      onError,
      onSuccess: invalidate,
    })
  );
  const rootReview = useMutation(
    orpc.admin.review.mutationOptions({ onError, onSuccess: invalidate })
  );
  if (word.roots.length === 0) {
    return null;
  }
  return (
    <section className="bg-card grid gap-2 rounded-lg border p-4">
      <h2 className="text-sm font-medium">Roots</h2>
      <ul className="divide-y">
        {word.roots.map((root) => (
          <li
            className="flex flex-wrap items-center gap-3 py-2"
            key={root.rootId}
          >
            <span className="font-headword text-stress text-base">
              {root.root}
            </span>
            <span className="text-muted-foreground text-sm">
              {root.alternants.join(", ")}
            </span>
            <span className="text-muted-foreground text-xs">Link</span>
            <ReviewBadge review={root.linkReview} />
            <ReviewButtons
              disabled={link.isPending}
              onReview={(review) =>
                link.mutate({ review, rootId: root.rootId, wordId: word.id })
              }
              review={root.linkReview}
            />
            <span className="text-muted-foreground text-xs">Root</span>
            <ReviewBadge review={root.rootReview} />
            <ReviewButtons
              disabled={rootReview.isPending}
              onReview={(review) =>
                rootReview.mutate({
                  ids: [root.rootId],
                  review,
                  target: "root",
                })
              }
              review={root.rootReview}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function WordEditor() {
  const { id } = Route.useParams();
  const wordId = Number(id);
  const invalidate = useInvalidate();
  const { data: word, error } = useQuery(
    orpc.admin.words.get.queryOptions({ input: { id: wordId } })
  );
  const review = useMutation(
    orpc.admin.review.mutationOptions({ onError, onSuccess: invalidate })
  );

  if (error) {
    return (
      <AdminShell title="Word">
        <p className="text-muted-foreground">{adminErrorText(error)}</p>
      </AdminShell>
    );
  }
  if (!word) {
    return <AdminShell title="Word">{null}</AdminShell>;
  }

  return (
    <AdminShell
      actions={
        <>
          <ReviewBadge review={word.review} />
          <ReviewButtons
            disabled={review.isPending}
            onReview={(state) =>
              review.mutate({ ids: [word.id], review: state, target: "word" })
            }
            review={word.review}
          />
          <Button
            nativeButton={false}
            render={<Link params={{ slug: word.slug }} to="/words/$slug" />}
            size="sm"
            variant="link"
          >
            Learner view
          </Button>
        </>
      }
      title={
        <span className="flex items-baseline gap-3">
          <Stressed className="font-headword text-3xl" text={word.lemma} />
          <span className="text-muted-foreground text-sm font-normal">
            rank {word.frequencyRank} · {word.slug}
            {word.editedAt ? " · edited" : ""}
          </span>
        </span>
      }
    >
      <WordForm key={`form-${word.updatedAt.valueOf()}`} word={word} />
      <SensesEditor key={`senses-${word.updatedAt.valueOf()}`} word={word} />
      <AiSection word={word} />
      <RootsSection word={word} />
      {word.sentences.length > 0 ? (
        <section className="bg-card grid gap-1 rounded-lg border p-4">
          <h2 className="text-sm font-medium">Example sentences</h2>
          <ul className="divide-y">
            {word.sentences.map((sentence) => (
              <SentenceRow key={sentence.id} sentence={sentence} />
            ))}
          </ul>
        </section>
      ) : null}
      {word.relations.length > 0 ? (
        <section className="bg-card grid gap-2 rounded-lg border p-4">
          <h2 className="text-sm font-medium">Related words</h2>
          <div className="flex flex-wrap gap-2">
            {word.relations.map((related) => (
              <Link
                className="hover:bg-muted rounded-md border px-2 py-1 text-sm"
                key={`${related.kind}-${related.id}`}
                params={{ id: String(related.id) }}
                to="/admin/words/$id"
              >
                <Stressed className="font-headword" text={related.lemma} />
                <span className="text-muted-foreground ml-1 text-xs">
                  {related.kind.replace("_", " ")}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      {word.collections.length > 0 ? (
        <p className="text-muted-foreground text-sm">
          In sets:{" "}
          {word.collections.map((set, index) => (
            <span key={set.id}>
              {index > 0 ? ", " : ""}
              <Link
                className="hover:underline"
                params={{ id: String(set.id) }}
                to="/admin/collections/$id"
              >
                {set.title}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
    </AdminShell>
  );
}
