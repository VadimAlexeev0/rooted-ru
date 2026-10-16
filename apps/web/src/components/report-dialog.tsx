import { REPORT_REASONS } from "@rooted-ru/client/words/report";
import type { ReportReason } from "@rooted-ru/client/words/report";
import { Button } from "@rooted-ru/ui/components/button";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { orpc } from "@/utils/orpc";

/**
 * "Report a problem" (spec §7.5): a reason and an optional note, sent to
 * the editors' queue.
 */
export function ReportDialog({
  lemma,
  onClose,
  wordId,
}: {
  wordId: number;
  lemma: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const close = () => {
    dialog.current?.close();
    onClose();
  };
  const report = useMutation(
    orpc.words.report.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: () => {
        toast.success("Thanks. An editor will take a look.");
        // Unmounting the dialog closes it.
        onClose();
      },
    })
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      aria-labelledby="report-title"
      className="bg-card text-foreground shadow-raised backdrop:bg-background/80 m-auto w-[calc(100%-2rem)] max-w-md rounded-[24px] p-0 backdrop:backdrop-blur-sm"
      onCancel={close}
      ref={dialog}
    >
      <form
        className="grid gap-4 p-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason) {
            report.mutate({ note: note.trim() || undefined, reason, wordId });
          }
        }}
      >
        <div className="grid gap-1">
          <h2 className="text-xl font-semibold" id="report-title">
            Report a problem
          </h2>
          <p className="text-muted-foreground text-[15px]">
            What’s wrong with <span lang="ru">{lemma.replaceAll("́", "")}</span>?
          </p>
        </div>
        <fieldset className="grid gap-1.5">
          <legend className="sr-only">Reason</legend>
          {REPORT_REASONS.map((option) => (
            <label
              className={cn(
                "has-focus-visible:ring-ring/50 flex cursor-pointer items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 text-[15px] has-focus-visible:ring-2",
                reason === option.value
                  ? "border-primary bg-primary/6"
                  : "hover:bg-foreground/[0.03] border-transparent"
              )}
              key={option.value}
            >
              <input
                checked={reason === option.value}
                className="accent-primary size-4"
                name="reason"
                onChange={() => setReason(option.value)}
                type="radio"
                value={option.value}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">
            Details <span className="text-muted-foreground">(optional)</span>
          </span>
          <textarea
            className="bg-background focus-visible:ring-ring/50 min-h-20 rounded-xl border px-3 py-2 text-[15px] outline-none focus-visible:ring-2"
            maxLength={1000}
            onChange={(event) => setNote(event.target.value)}
            placeholder="What should it be?"
            value={note}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Button onClick={close} type="button" variant="outline">
            Cancel
          </Button>
          <Button disabled={!reason || report.isPending} type="submit">
            Send report
          </Button>
        </div>
      </form>
    </dialog>
  );
}
