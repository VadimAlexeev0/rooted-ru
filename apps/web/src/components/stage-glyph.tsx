import { cn } from "@rooted-ru/ui/lib/utils";

import { STAGE_LABELS } from "./stage-dot";
import type { Stage } from "./stage-dot";

const LEVEL: Record<Stage, number> = {
  growing: 2,
  learning: 1,
  new: 0,
  rooted: 4,
  solid: 3,
};

const FILL: Record<Stage, string> = {
  growing: "bg-stage-growing",
  learning: "bg-stage-learning",
  new: "bg-border",
  rooted: "bg-stage-rooted",
  solid: "bg-stage-solid",
};

const HEIGHTS = [0.36, 0.57, 0.79, 1] as const;

/**
 * Memory strength as one to four rising bars (the deck redesign): Learning
 * fills one, Rooted all four. The label goes to screen readers.
 */
export function StageGlyph({
  className,
  size = 14,
  stage,
}: {
  stage: Stage;
  size?: number;
  className?: string;
}) {
  const level = LEVEL[stage];
  const bar = Math.max(2, Math.round(size * 0.21));
  return (
    <span
      className={cn("inline-flex shrink-0 items-end", className)}
      title={STAGE_LABELS[stage]}
      style={{ gap: Math.max(1, Math.round(bar * 0.6)), height: size }}
    >
      <span className="sr-only">{STAGE_LABELS[stage]}</span>
      {HEIGHTS.map((height, index) => (
        <span
          aria-hidden
          className={cn(
            "rounded-[1px]",
            index < level ? FILL[stage] : "bg-foreground/15"
          )}
          key={height}
          style={{ height: Math.round(size * height), width: bar }}
        />
      ))}
    </span>
  );
}
