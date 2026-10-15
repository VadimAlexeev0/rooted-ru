import { StageDot } from "../stage-dot";
import type { Stage } from "../stage-dot";

// Stages read as depth: each one sits further below the ground line, as a
// word's memory gets stronger (product spec §5.1).
const STAGES: { stage: Stage; line: string; depth: string }[] = [
  {
    depth: "sm:pl-0",
    line: "Just planted. You'll see it again within the day, then the next.",
    stage: "learning",
  },
  {
    depth: "sm:pl-10",
    line: "Starting to stick. Reviews come a few days apart.",
    stage: "growing",
  },
  {
    depth: "sm:pl-20",
    line: "Holds for a week or more between reviews.",
    stage: "solid",
  },
  {
    depth: "sm:pl-30",
    line: "Long-term memory. It comes back every couple of months, to stay.",
    stage: "rooted",
  },
];

export function StageDepth() {
  return (
    <ol className="border-primary/35 grid gap-7 border-l pl-6 sm:gap-9">
      {STAGES.map(({ depth, line, stage }) => (
        <li className={`grid gap-1 ${depth}`} key={stage}>
          <StageDot className="font-medium" stage={stage} />
          <p className="text-muted-foreground max-w-sm">{line}</p>
        </li>
      ))}
    </ol>
  );
}
