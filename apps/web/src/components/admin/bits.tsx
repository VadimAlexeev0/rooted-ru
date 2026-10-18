import { Button } from "@rooted-ru/ui/components/button";
import { cn } from "@rooted-ru/ui/lib/utils";
import type { ComponentProps } from "react";

export type Review = "pending" | "approved" | "rejected";

const REVIEW_STYLES: Record<Review, string> = {
  approved: "bg-primary/10 text-primary",
  pending: "bg-stress/10 text-stress",
  rejected: "bg-forgot/10 text-forgot",
};

/** A review state as a small pill, always with its word. */
export function ReviewBadge({ review }: { review: Review }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-sm px-1.5 py-0.5 text-xs font-medium capitalize",
        REVIEW_STYLES[review]
      )}
    >
      {review}
    </span>
  );
}

/** Approve and reject buttons for one row or a selection. */
export function ReviewButtons({
  disabled,
  onReview,
  review,
}: {
  disabled?: boolean;
  onReview: (review: Review) => void;
  review?: Review;
}) {
  return (
    <div className="flex gap-1">
      <Button
        disabled={disabled || review === "approved"}
        onClick={() => onReview("approved")}
        size="sm"
        variant="outline"
      >
        Approve
      </Button>
      <Button
        disabled={disabled || review === "rejected"}
        onClick={() => onReview("rejected")}
        size="sm"
        variant="ghost"
      >
        Reject
      </Button>
    </div>
  );
}

/** A native select styled like the Input. */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "border-input focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 h-9 rounded-md border bg-transparent px-2 text-sm outline-none focus-visible:ring-1",
        className
      )}
      {...props}
    />
  );
}

/** "1–50 of 1,234" with previous and next. */
export function Pager({
  onPage,
  page,
  pageSize,
  total,
}: {
  onPage: (page: number) => void;
  page: number;
  pageSize: number;
  total: number;
}) {
  const first = total === 0 ? 0 : page * pageSize + 1;
  const last = Math.min(total, (page + 1) * pageSize);
  return (
    <div className="text-muted-foreground flex items-center justify-end gap-3 text-sm">
      <span>
        {first}–{last} of {total.toLocaleString("en-GB")}
      </span>
      <Button
        disabled={page === 0}
        onClick={() => onPage(page - 1)}
        size="sm"
        variant="outline"
      >
        Previous
      </Button>
      <Button
        disabled={last >= total}
        onClick={() => onPage(page + 1)}
        size="sm"
        variant="outline"
      >
        Next
      </Button>
    </div>
  );
}

/** Moves one item of a list to a new index. */
export function moveItem<T>(
  items: readonly T[],
  from: number,
  to: number
): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) {
    next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
  }
  return next;
}

export const tableClass = "w-full text-left text-sm";
export const thClass = "text-muted-foreground px-3 py-2 font-medium";
export const tdClass = "px-3 py-2 align-top";

/** The server's own wording for errors it names, keyed by message. */
const NAMED: Record<string, string> = {
  "already-handled": "Someone already handled this. Reload to see it.",
  "not a sense of this word":
    "That meaning belongs to another word now. Reload and try again.",
  "slug-taken": "That slug is taken.",
};

/**
 * What to tell an admin when a load or save fails, in place of the raw
 * oRPC message ("Not Found", "Input validation failed", "Failed to fetch").
 */
export function adminErrorText(error: unknown): string {
  const { code, data, message } = (error ?? {}) as {
    code?: unknown;
    data?: { issues?: { message?: string; path?: unknown[] }[] };
    message?: unknown;
  };
  const text = typeof message === "string" ? message : "";
  const named = NAMED[text];
  if (named) {
    return named;
  }
  if (code === "NOT_FOUND") {
    return "Not found. It may have been deleted.";
  }
  const issues = data?.issues ?? [];
  if (code === "BAD_REQUEST" && issues.length > 0) {
    const fields = issues
      .map((issue) => issue.path?.join(".") ?? "")
      .filter(Boolean);
    return fields.length > 0
      ? `Check ${[...new Set(fields)].join(", ")}.`
      : "Check the fields and try again.";
  }
  if (error instanceof TypeError || text === "Failed to fetch") {
    return "Couldn’t reach the server. Check the connection and try again.";
  }
  // Messages the server writes for people end with a full stop.
  return text.endsWith(".") ? text : "Something went wrong. Try again.";
}
