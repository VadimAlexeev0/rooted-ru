import { cn } from "@rooted-ru/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import type { LinkProps } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Grouped, inset rows (the deck redesign's settings and word lists): a
 * small header, a white group with hairlines between rows, a footnote.
 */
export function ListGroup({
  children,
  className,
  footer,
  header,
}: {
  header?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("grid gap-2", className)}>
      {header ? (
        <h2 className="text-muted-foreground px-4 text-[13px] font-semibold">
          {header}
        </h2>
      ) : null}
      <ul className="bg-card divide-border [&>li+li]:border-border/80 overflow-hidden rounded-2xl [&>li+li]:border-t">
        {children}
      </ul>
      {footer ? (
        <div className="text-muted-foreground px-4 text-[13px] leading-[18px]">
          {footer}
        </div>
      ) : null}
    </section>
  );
}

type Tone = "default" | "primary" | "danger";

const TONE: Record<Tone, string> = {
  danger: "text-forgot",
  default: "text-foreground",
  primary: "text-primary",
};

const ROW =
  "relative flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left outline-none";
const PRESSABLE =
  "hover:bg-foreground/[0.03] active:bg-foreground/5 focus-visible:bg-foreground/5 focus-visible:ring-ring/50 focus-visible:ring-2 focus-visible:ring-inset transition-colors";

/**
 * One row: label (and a detail line), a value, then a chevron when it
 * leads somewhere. Give it `to` for a link or `onClick` for an action.
 */
export function ListRow({
  accessory,
  chevron,
  detail,
  label,
  leading,
  onClick,
  params,
  search,
  to,
  tone = "default",
  value,
}: {
  label: ReactNode;
  detail?: ReactNode;
  value?: ReactNode;
  leading?: ReactNode;
  accessory?: ReactNode;
  chevron?: boolean;
  tone?: Tone;
  onClick?: () => void;
  to?: LinkProps["to"];
  params?: LinkProps["params"];
  search?: LinkProps["search"];
}) {
  const body = (
    <>
      {leading}
      <span className="grid min-w-0 flex-1 grid-cols-1 gap-0.5">
        {typeof label === "string" ? (
          <span
            className={cn("truncate text-[17px] leading-[22px]", TONE[tone])}
          >
            {label}
          </span>
        ) : (
          label
        )}
        {detail ? (
          <span className="text-muted-foreground text-sm leading-[19px]">
            {detail}
          </span>
        ) : null}
      </span>
      {typeof value === "string" ? (
        <span className="text-muted-foreground text-[17px]">{value}</span>
      ) : (
        value
      )}
      {accessory}
      {chevron ? (
        <ChevronRight
          aria-hidden
          className="text-muted-foreground/70 size-[18px] shrink-0"
          strokeWidth={2}
        />
      ) : null}
    </>
  );
  if (to) {
    return (
      <li>
        <Link
          className={cn(ROW, PRESSABLE)}
          params={params}
          search={search}
          to={to}
        >
          {body}
        </Link>
      </li>
    );
  }
  if (onClick) {
    return (
      <li>
        <button className={cn(ROW, PRESSABLE)} onClick={onClick} type="button">
          {body}
        </button>
      </li>
    );
  }
  return (
    <li>
      <div className={ROW}>{body}</div>
    </li>
  );
}
