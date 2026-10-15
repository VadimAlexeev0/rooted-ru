import { cn } from "@rooted-ru/ui/lib/utils";

export type Stage = "new" | "learning" | "growing" | "solid" | "rooted";

export const STAGE_LABELS: Record<Stage, string> = {
  growing: "Growing",
  learning: "Learning",
  new: "New",
  rooted: "Rooted",
  solid: "Solid",
};

const STAGE_COLOURS: Record<Stage, string> = {
  growing: "bg-stage-growing",
  learning: "bg-stage-learning",
  new: "border border-muted-foreground/50",
  rooted: "bg-stage-rooted",
  solid: "bg-stage-solid",
};

/** A stage dot, always with its label: colour never carries meaning alone. */
export function StageDot({
  className,
  showLabel = true,
  stage,
}: {
  className?: string;
  showLabel?: boolean;
  stage: Stage;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span
        aria-hidden
        className={cn("size-2.5 rounded-full", STAGE_COLOURS[stage])}
      />
      <span className={showLabel ? "text-sm" : "sr-only"}>
        {STAGE_LABELS[stage]}
      </span>
    </span>
  );
}
