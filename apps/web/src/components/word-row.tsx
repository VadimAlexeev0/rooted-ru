import { Stressed } from "@rooted-ru/ui/components/stressed";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";

import { orpc } from "@/utils/orpc";

import { ListGroup, ListRow } from "./list";
import type { Stage } from "./stage-dot";
import { StageGlyph } from "./stage-glyph";

export interface MarkedWord {
  id: number;
  slug: string;
  lemma: string;
  gloss: string | null;
  stage: Stage;
  queued: boolean;
}

/** A studied word shows its strength; a new one offers "Study" (§7.6). */
function QueueAction({ word }: { word: MarkedWord }) {
  const queryClient = useQueryClient();
  const queue = useMutation(
    orpc.study.queue.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(),
    })
  );
  if (word.stage !== "new") {
    return <StageGlyph stage={word.stage} />;
  }
  if (word.queued || queue.isSuccess) {
    return (
      <span className="text-muted-foreground inline-flex items-center gap-1 text-[13px] font-medium">
        <Check aria-hidden className="size-[15px]" strokeWidth={2} />
        Next round
      </span>
    );
  }
  return (
    <button
      aria-label={`Study ${word.lemma.replaceAll("́", "")} next`}
      className="bg-primary/10 text-primary hover:bg-primary/15 focus-visible:ring-ring/50 relative inline-flex h-8 items-center gap-1 rounded-full px-3 text-[13px] font-semibold outline-none after:absolute after:-inset-1.5 after:content-[''] focus-visible:ring-2 disabled:opacity-50"
      disabled={queue.isPending}
      onClick={() => queue.mutate({ wordId: word.id })}
      type="button"
    >
      <Plus aria-hidden className="size-[15px]" strokeWidth={2.25} />
      Study
    </button>
  );
}

/** Words as grouped rows: headword over gloss, then strength or Study. */
export function WordList({
  header,
  words,
}: {
  words: readonly MarkedWord[];
  header?: string;
}) {
  return (
    <ListGroup header={header}>
      {words.map((word) => (
        <ListRow
          accessory={<QueueAction word={word} />}
          key={word.id}
          label={
            <span className="grid min-w-0">
              <Stressed
                className="font-headword text-xl/[29px]"
                text={word.lemma}
              />
              {word.gloss ? (
                <span className="text-muted-foreground truncate text-sm/[19px]">
                  {word.gloss}
                </span>
              ) : null}
            </span>
          }
          params={{ slug: word.slug }}
          to="/words/$slug"
        />
      ))}
    </ListGroup>
  );
}
