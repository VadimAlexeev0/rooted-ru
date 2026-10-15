import type { WordDetail } from "@rooted-ru/client/api";
import { formsTables } from "@rooted-ru/client/words/forms";
import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Bookmark, BookmarkCheck } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { StageDot } from "@/components/stage-dot";
import { WordLabels } from "@/components/word-labels";
import { analytics } from "@/lib/analytics";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/words/$slug")({
  component: WordRoute,
});

const DUE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

function dueLine(due: Date | null) {
  if (!due) {
    return null;
  }
  const days = Math.round((due.getTime() - Date.now()) / 86_400_000);
  if (days <= 0) {
    return "Due now";
  }
  if (days === 1) {
    return "Next review tomorrow";
  }
  return `Next review ${DUE.format(due)}`;
}

/** Stage line plus "Study this word" (product spec §7.5). */
function Progress({ wordId }: { wordId: number }) {
  const queryClient = useQueryClient();
  const progress = useQuery(
    orpc.study.word.queryOptions({ input: { wordId } })
  );
  const onSuccess = () =>
    queryClient.invalidateQueries({ queryKey: orpc.study.key() });
  const queue = useMutation(orpc.study.queue.mutationOptions({ onSuccess }));
  const save = useMutation(
    orpc.words.save.mutationOptions({
      onSuccess: (_, input) => {
        analytics().track("word_saved", { saved: input.saved });
        return queryClient.invalidateQueries();
      },
    })
  );
  const unqueue = useMutation(
    orpc.study.unqueue.mutationOptions({ onSuccess })
  );
  const { data } = progress;
  if (!data) {
    return <Skeleton className="h-10 w-full" />;
  }
  const busy = queue.isPending || unqueue.isPending;
  const saved = save.isPending ? !data.saved : data.saved;
  return (
    <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
      <div className="flex items-center gap-3">
        <StageDot stage={data.stage} />
        <span className="text-muted-foreground text-sm">
          {dueLine(data.due)}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          aria-pressed={saved}
          disabled={save.isPending}
          onClick={() => save.mutate({ saved: !data.saved, wordId })}
          variant="ghost"
        >
          {saved ? <BookmarkCheck /> : <Bookmark />}
          {saved ? "Saved" : "Save"}
        </Button>
        {data.stage === "new" && data.queued ? (
          <Button
            disabled={busy}
            onClick={() => unqueue.mutate({ wordId })}
            variant="outline"
          >
            Queued · Remove
          </Button>
        ) : null}
        {data.stage === "new" && !data.queued ? (
          <Button disabled={busy} onClick={() => queue.mutate({ wordId })}>
            Study this word
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function WordLink({
  word,
}: {
  word: { slug: string; lemma: string; gloss: string | null };
}) {
  return (
    <Link
      className="hover:bg-muted inline-flex items-baseline gap-2 rounded-md border px-3 py-1.5"
      params={{ slug: word.slug }}
      to="/words/$slug"
    >
      <Stressed className="font-headword" text={word.lemma} />
      {word.gloss ? (
        <span className="text-muted-foreground text-sm">{word.gloss}</span>
      ) : null}
    </Link>
  );
}

function Forms({ word }: { word: WordDetail & object }) {
  const tables = formsTables(word.pos, word.forms);
  if (tables.length === 0) {
    return null;
  }
  return (
    <section className="grid gap-4">
      <h2 className="text-sm font-medium">Forms</h2>
      {tables.map((table) => (
        <div className="overflow-x-auto rounded-lg border" key={table.title}>
          <table className="w-full text-left text-sm">
            <caption className="text-muted-foreground px-4 pt-3 text-left text-xs font-medium">
              {table.title}
            </caption>
            {table.columns.length > 0 ? (
              <thead>
                <tr>
                  <th className="px-4 py-2" scope="col">
                    <span className="sr-only">Form</span>
                  </th>
                  {table.columns.map((column) => (
                    <th
                      className="text-muted-foreground px-4 py-2 font-medium"
                      key={column}
                      scope="col"
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
            ) : null}
            <tbody className="divide-y">
              {table.rows.map((row) => (
                <tr key={row.label}>
                  <th
                    className="text-muted-foreground px-4 py-2 font-normal"
                    scope="row"
                  >
                    {row.label}
                  </th>
                  {row.cells.map((cell, index) => (
                    <td
                      className="font-headword px-4 py-2 text-base"
                      key={index}
                    >
                      {cell ? <Stressed text={cell} /> : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}

function WordRoute() {
  const { slug } = Route.useParams();
  const query = useQuery(orpc.words.get.queryOptions({ input: { slug } }));

  if (query.isPending) {
    return (
      <AppShell>
        <div className="grid gap-4 pt-6">
          <Skeleton className="h-14 w-48" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </AppShell>
    );
  }

  const word = query.data;
  if (!word) {
    return (
      <AppShell>
        <div className="grid gap-4 pt-10 text-center">
          <p className="text-lg">We couldn’t find that word.</p>
          <Button
            nativeButton={false}
            render={<Link to="/today" />}
            variant="link"
          >
            Back to Today
          </Button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <article className="grid gap-8 pt-4">
        <header className="grid gap-2">
          <h1 className="font-headword text-[44px]/[52px] font-medium">
            <Stressed text={word.lemma} />
          </h1>
          <p className="text-muted-foreground text-sm">
            {word.translit}
            {word.ipa ? ` · ${word.ipa}` : null}
          </p>
          <WordLabels
            aspect={word.aspect}
            gender={word.gender}
            pos={word.pos}
          />
        </header>

        <Progress wordId={word.id} />

        <section className="grid gap-2">
          <h2 className="text-sm font-medium">Meaning</h2>
          <ol className="grid list-decimal gap-1 pl-5">
            {word.senses.map((sense) => (
              <li key={sense.id}>
                {sense.gloss}
                {sense.labels.length > 0 ? (
                  <span className="text-muted-foreground text-sm">
                    {" "}
                    ({sense.labels.join(", ")})
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </section>

        {word.aspectPartners.length > 0 ? (
          <section className="grid gap-2">
            <h2 className="text-sm font-medium">Aspect partner</h2>
            <div className="flex flex-wrap gap-2">
              {word.aspectPartners.map((partner) => (
                <WordLink key={partner.id} word={partner} />
              ))}
            </div>
          </section>
        ) : null}

        {word.examples.length > 0 ? (
          <section className="grid gap-3">
            <h2 className="text-sm font-medium">Examples</h2>
            <ul className="grid gap-3">
              {word.examples.map((example) => (
                <li
                  className="bg-muted/60 grid gap-1 rounded-lg px-4 py-3"
                  key={example.id}
                >
                  <Stressed
                    className="font-headword text-[17px]/[26px]"
                    text={example.ru}
                  />
                  <span className="text-muted-foreground text-[13px]/[18px]">
                    {example.en}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {word.roots.map((wordRoot) => (
          <section className="grid gap-3" key={wordRoot.id}>
            <h2 className="text-sm font-medium">
              Root{" "}
              <span className="text-stress font-headword text-base">
                {wordRoot.root}
              </span>
              {wordRoot.alternants.length > 0 ? (
                <span className="text-muted-foreground font-normal">
                  {" "}
                  ({wordRoot.alternants.join(", ")})
                </span>
              ) : null}
            </h2>
            {wordRoot.family.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {wordRoot.family.map((member) => (
                  <WordLink key={member.id} word={member} />
                ))}
              </div>
            ) : null}
          </section>
        ))}

        <Forms word={word} />

        {word.related.length > 0 ? (
          <section className="grid gap-3">
            <h2 className="text-sm font-medium">Related</h2>
            <div className="flex flex-wrap gap-2">
              {word.related.map((related) => (
                <WordLink key={related.id} word={related} />
              ))}
            </div>
          </section>
        ) : null}
      </article>
    </AppShell>
  );
}
