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
      aria-label="Session progress"
      className="bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary h-1 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:transition-[width] [&::-webkit-progress-value]:duration-300"
      max={Math.max(total, 1)}
      value={done}
    />
  );
}
