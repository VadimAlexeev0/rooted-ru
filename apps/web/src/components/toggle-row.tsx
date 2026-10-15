import { cn } from "@rooted-ru/ui/lib/utils";
import type { ReactNode } from "react";

/**
 * A grouped row with an on/off switch: a real checkbox with role="switch",
 * so the whole row is the label and Space toggles it.
 */
export function ToggleRow({
  checked,
  detail,
  disabled = false,
  label,
  onChange,
}: {
  label: ReactNode;
  detail?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <li>
      <label
        className={cn(
          "has-focus-visible:ring-ring/50 hover:bg-foreground/[0.03] flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-inset",
          disabled && "cursor-default opacity-60"
        )}
      >
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-[17px] leading-[22px]">{label}</span>
          {detail ? (
            <span className="text-muted-foreground text-sm leading-[19px]">
              {detail}
            </span>
          ) : null}
        </span>
        <input
          aria-checked={checked}
          checked={checked}
          className="peer sr-only"
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          role="switch"
          type="checkbox"
        />
        <span
          aria-hidden
          className={cn(
            "relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200",
            checked ? "bg-primary" : "bg-foreground/15"
          )}
        >
          <span
            className={cn(
              "absolute top-[2px] left-[2px] size-[27px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.18)] transition-transform duration-200 ease-out",
              checked && "translate-x-5"
            )}
          />
        </span>
      </label>
    </li>
  );
}
