import { cn } from "@rooted-ru/ui/lib/utils";
import { useRouter } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

/** The round back button of pushed pages (deck redesign). */
export function BackButton({ className }: { className?: string }) {
  const router = useRouter();
  return (
    <button
      aria-label="Back"
      className={cn(
        "bg-foreground/[0.07] hover:bg-foreground/10 focus-visible:ring-ring/50 grid size-9 place-items-center rounded-full transition-colors outline-none focus-visible:ring-2",
        className
      )}
      onClick={() => {
        if (window.history.length > 1) {
          router.history.back();
        } else {
          router.navigate({ to: "/today" });
        }
      }}
      type="button"
    >
      <ChevronLeft aria-hidden className="size-5" strokeWidth={2.25} />
    </button>
  );
}

/**
 * A page's large title, with an optional eyebrow above it, a back button
 * for pushed pages and actions on the right.
 */
export function PageHeader({
  actions,
  back = false,
  eyebrow,
  title,
}: {
  title?: ReactNode;
  eyebrow?: ReactNode;
  back?: boolean;
  actions?: ReactNode;
}) {
  return (
    <header className="grid gap-2 pt-2 sm:pt-4">
      {back || actions ? (
        <div className="flex items-center justify-between gap-3">
          {back ? <BackButton /> : <span />}
          {actions ? (
            <div className="flex items-center gap-2">{actions}</div>
          ) : null}
        </div>
      ) : null}
      {title ? (
        <div className="grid gap-0.5">
          {eyebrow ? (
            <p className="text-muted-foreground text-[15px] font-medium">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="text-[34px]/[41px] font-semibold tracking-[-0.02em]">
            {title}
          </h1>
        </div>
      ) : null}
    </header>
  );
}
