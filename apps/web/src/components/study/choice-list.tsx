import { cn } from "@rooted-ru/ui/lib/utils";
import { Check, X } from "lucide-react";

/**
 * The four meanings for a Check. After an answer the right one is outlined
 * green and a wrong pick struck through, with icons as well as colour.
 */
export function ChoiceList({
  correctOption,
  disabled,
  onPick,
  options,
  picked,
}: {
  options: { gloss: string | null }[];
  onPick: (index: number) => void;
  picked: number | null;
  correctOption: number | null;
  disabled: boolean;
}) {
  const answered = picked !== null && correctOption !== null;
  return (
    <ol className="grid gap-2">
      {options.map((option, index) => {
        const isRight = answered && index === correctOption;
        const isWrongPick =
          answered && index === picked && index !== correctOption;
        return (
          <li key={index}>
            <button
              className={cn(
                "bg-background hover:bg-foreground/[0.04] focus-visible:ring-ring/50 flex min-h-[54px] w-full items-center gap-3 rounded-2xl border-2 border-transparent px-4 py-3 text-left text-[17px] transition-colors outline-none focus-visible:ring-2 disabled:cursor-default",
                isRight && "border-primary bg-primary/8",
                isWrongPick && "border-forgot bg-forgot/8",
                // The others step back but stay readable (AA contrast).
                answered &&
                  !isRight &&
                  !isWrongPick &&
                  "bg-background/60 text-muted-foreground"
              )}
              disabled={disabled || answered}
              onClick={() => onPick(index)}
              type="button"
            >
              <kbd className="text-muted-foreground hidden w-4 font-sans text-xs sm:inline">
                {index + 1}
              </kbd>
              <span
                className="line-clamp-2 flex-1"
                title={option.gloss ?? undefined}
              >
                {option.gloss ?? "—"}
              </span>
              {isRight ? (
                <Check aria-label="Correct" className="text-primary size-5" />
              ) : null}
              {isWrongPick ? (
                <X aria-label="Your pick" className="text-forgot size-5" />
              ) : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
