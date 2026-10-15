/** The thin bar at the top of a session. */
export function SessionProgress({
  done,
  total,
}: {
  done: number;
  total: number;
}) {
  return (
    <progress
      aria-label="Round progress"
      className="bg-foreground/[0.08] [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-foreground/[0.08] [&::-webkit-progress-value]:bg-primary h-1.5 flex-1 appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:rounded-full [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:transition-[width] [&::-webkit-progress-value]:duration-300"
      max={Math.max(total, 1)}
      value={done}
    />
  );
}
