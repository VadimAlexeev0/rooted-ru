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
  hideLegend = false,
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
  hideLegend?: boolean;
}) {
  const name = useId();
  const rows = layout === "rows";
  return (
    <fieldset className="grid gap-2">
      <legend
        className={cn(
          rows || hideLegend
            ? "sr-only"
            : "text-foreground mb-2 text-sm font-medium"
        )}
      >
        {legend}
      </legend>
      <div
        className={cn(
          rows
            ? "grid gap-2"
            : "bg-foreground/[0.07] grid auto-cols-fr grid-flow-col rounded-[10px] p-0.5"
        )}
      >
        {options.map((option) => (
          <label
            className={cn(
              "has-[:focus-visible]:ring-ring/50 cursor-pointer transition-colors has-[:focus-visible]:ring-2",
              rows
                ? "bg-card hover:bg-muted has-[:checked]:border-primary has-[:checked]:ring-primary/30 grid min-h-14 gap-0.5 rounded-md border px-4 py-3 has-[:checked]:ring-1"
                : "text-foreground has-[:checked]:bg-card grid h-8 place-items-center rounded-lg px-3 text-sm font-medium has-[:checked]:font-semibold has-[:checked]:shadow-[0_1px_3px_rgba(28,33,29,0.12)]"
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
