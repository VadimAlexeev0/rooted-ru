import { cn } from "@rooted-ru/ui/lib/utils";
import { useId } from "react";

export interface Option<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

/**
 * A real radio group styled as tappable rows (onboarding) or a compact
 * segmented row (settings). Arrow keys move between options as usual.
 */
export function OptionGroup<T extends string>({
  layout = "rows",
  legend,
  onChange,
  options,
  value,
}: {
  legend: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  layout?: "rows" | "segmented";
}) {
  const name = useId();
  const rows = layout === "rows";
  return (
    <fieldset className="grid gap-2">
      <legend
        className={cn(
          rows ? "sr-only" : "text-foreground mb-2 text-sm font-medium"
        )}
      >
        {legend}
      </legend>
      <div
        className={cn(
          rows ? "grid gap-2" : "bg-muted inline-flex w-fit rounded-md p-1"
        )}
      >
        {options.map((option) => (
          <label
            className={cn(
              "has-[:focus-visible]:ring-ring/50 cursor-pointer transition-colors has-[:focus-visible]:ring-2",
              rows
                ? "bg-card hover:bg-muted has-[:checked]:border-primary has-[:checked]:ring-primary/30 grid min-h-14 gap-0.5 rounded-md border px-4 py-3 has-[:checked]:ring-1"
                : "text-muted-foreground has-[:checked]:bg-card has-[:checked]:text-foreground has-[:checked]:shadow-raised rounded-[7px] px-3 py-1.5 text-sm"
            )}
            key={option.value}
          >
            <input
              checked={value === option.value}
              className="sr-only"
              name={name}
              onChange={() => onChange(option.value)}
              type="radio"
              value={option.value}
            />
            <span className={rows ? "text-base" : undefined}>
              {option.label}
            </span>
            {rows && option.hint ? (
              <span className="text-muted-foreground text-sm">
                {option.hint}
              </span>
            ) : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
