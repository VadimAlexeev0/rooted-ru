import { cn } from "@rooted-ru/ui/lib/utils";

/** "rooted" in Literata with "russian" muted beside it (design system §3). */
export function Wordmark({
  className,
  short = false,
}: {
  className?: string;
  short?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5", className)}>
      <span className="font-headword text-primary text-xl font-semibold tracking-tight">
        rooted
      </span>
      {short ? null : (
        <span className="text-muted-foreground text-sm">russian</span>
      )}
    </span>
  );
}
