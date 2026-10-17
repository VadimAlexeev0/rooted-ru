import type { ApiOutputs } from "@rooted-ru/client/api";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { orpc } from "@/utils/orpc";

type AdminWord = ApiOutputs["admin"]["words"]["get"];

export const FLAG_LABELS: Record<string, string> = {
  aspect: "Aspect",
  gender: "Gender",
  homograph: "Homograph",
  other: "Other",
  refused: "Declined by Claude",
  sense: "Meaning",
  stress: "Stress",
};

const onError = (error: Error) => {
  toast.error(error.message);
};

/**
 * What the AI pipeline (M9) changed on this word, and what it flagged. Its
 * output is already live for learners; Undo puts back the previous version.
 */
export function AiSection({ word }: { word: AdminWord }) {
  const queryClient = useQueryClient();
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
  const undo = useMutation(
    orpc.admin.ai.undoWord.mutationOptions({ onError, onSuccess: invalidate })
  );
  const resolve = useMutation(
    orpc.admin.ai.flags.resolve.mutationOptions({
      onError,
      onSuccess: invalidate,
    })
  );
  const live = word.ai.find((row) => row.current);
  const openFlags = word.flags.filter((flag) => flag.status === "open");
  if (!live && openFlags.length === 0) {
    return null;
  }
  const sentenceText = (id: number) =>
    word.sentences.find((s) => s.id === id)?.ru ?? `#${id}`;
  return (
    <section className="bg-card grid gap-3 rounded-lg border p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium">AI output</h2>
        {live ? (
          <span className="flex items-center gap-2">
            <Link
              className="text-muted-foreground text-xs hover:underline"
              to="/admin/ai"
            >
              run {live.runId}
            </Link>
            <Button
              disabled={undo.isPending}
              onClick={() => undo.mutate({ wordId: word.id })}
              size="sm"
              variant="outline"
            >
              Undo
            </Button>
          </span>
        ) : null}
      </div>
      {live ? (
        <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
          {word.senses.map((sense) => {
            const short = live.glosses[String(sense.position)];
            return short ? (
              <div className="contents" key={sense.id}>
                <dt className="text-muted-foreground truncate">
                  {sense.gloss}
                </dt>
                <dd className="font-medium">{short}</dd>
              </div>
            ) : null;
          })}
          {live.usageNote ? (
            <>
              <dt className="text-muted-foreground">Usage note</dt>
              <dd>{live.usageNote}</dd>
            </>
          ) : null}
          {live.cardSentenceId ? (
            <>
              <dt className="text-muted-foreground">Card sentence</dt>
              <dd>
                <Stressed text={sentenceText(live.cardSentenceId)} />
              </dd>
            </>
          ) : null}
          {live.hiddenSentenceIds.length > 0 ? (
            <>
              <dt className="text-muted-foreground">Hidden sentences</dt>
              <dd className="grid gap-0.5">
                {live.hiddenSentenceIds.map((id) => (
                  <Stressed
                    className="line-through opacity-70"
                    key={id}
                    text={sentenceText(id)}
                  />
                ))}
              </dd>
            </>
          ) : null}
        </dl>
      ) : null}
      {openFlags.length > 0 ? (
        <ul className="grid gap-2">
          {openFlags.map((flag) => (
            <li
              className="bg-muted/50 flex flex-wrap items-start justify-between gap-2 rounded-md p-2 text-sm"
              key={flag.id}
            >
              <span>
                <span className="font-medium">
                  {FLAG_LABELS[flag.kind] ?? flag.kind}:
                </span>{" "}
                {flag.note}
              </span>
              <span className="flex gap-2">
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
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
