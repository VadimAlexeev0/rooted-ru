import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";

import { orpc } from "@/utils/orpc";

import type { Stage } from "./stage-dot";
import { StageDot } from "./stage-dot";

export interface MarkedWord {
  id: number;
  slug: string;
  lemma: string;
  gloss: string | null;
  stage: Stage;
  queued: boolean;
}

/** Queue a new word to study next, from any word list (§7.6). */
function QueueButton({ word }: { word: MarkedWord }) {
  const queryClient = useQueryClient();
  const queue = useMutation(
    orpc.study.queue.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries(),
    })
  );
  if (word.stage !== "new") {
    return <StageDot className="w-24 justify-end" stage={word.stage} />;
  }
  if (word.queued || queue.isSuccess) {
    return (
      <span className="text-muted-foreground inline-flex w-24 items-center justify-end gap-1 text-sm">
        <Check aria-hidden className="size-4" /> Queued
      </span>
    );
  }
  return (
    <Button
      aria-label={`Study ${word.lemma.replaceAll("́", "")} next`}
      className="w-24"
      disabled={queue.isPending}
      onClick={() => queue.mutate({ wordId: word.id })}
      size="sm"
      variant="outline"
    >
      <Plus /> Study
    </Button>
  );
}

/** A word in a list: headword, gloss, and its stage or a Study button. */
export function WordRow({ word }: { word: MarkedWord }) {
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <Link
        className="flex min-w-0 flex-1 items-baseline gap-3 underline-offset-4 hover:underline"
        params={{ slug: word.slug }}
        to="/words/$slug"
      >
        <Stressed
          className="font-headword shrink-0 text-lg"
          text={word.lemma}
        />
        <span className="text-muted-foreground truncate text-sm">
          {word.gloss}
        </span>
      </Link>
      <QueueButton word={word} />
    </li>
  );
}
