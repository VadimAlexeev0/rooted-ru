import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Wordmark } from "../wordmark";

const NAV = [
  { label: "Overview", to: "/admin" },
  { label: "Words", to: "/admin/words" },
  { label: "Sentences", to: "/admin/sentences" },
  { label: "Roots", to: "/admin/roots" },
  { label: "Drafts", to: "/admin/drafts" },
  { label: "Sets", to: "/admin/collections" },
  { label: "Learners", to: "/admin/learners" },
  { label: "Reports", to: "/admin/reports" },
  { label: "AI", to: "/admin/ai" },
] as const;

/** Admin pages: denser, full width, with a nav rail (product spec §7.11). */
export function AdminShell({
  actions,
  children,
  title,
}: {
  actions?: ReactNode;
  children: ReactNode;
  title: ReactNode;
}) {
  return (
    <div className="grid min-h-svh md:grid-cols-[200px_1fr]">
      <nav
        aria-label="Admin"
        className="bg-card flex gap-1 overflow-x-auto border-b p-3 md:flex-col md:border-r md:border-b-0"
      >
        <Link className="mb-3 hidden px-2 md:block" to="/today">
          <Wordmark />
        </Link>
        {NAV.map((item) => (
          <Link
            activeOptions={{ exact: item.to === "/admin" }}
            activeProps={{ className: "bg-muted font-medium" }}
            className="hover:bg-muted rounded-md px-3 py-1.5 text-sm whitespace-nowrap"
            key={item.to}
            to={item.to}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <main className="grid content-start gap-4 p-4 md:p-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">{title}</h1>
          {actions ? (
            <div className="flex flex-wrap gap-2">{actions}</div>
          ) : null}
        </header>
        {children}
      </main>
    </div>
  );
}
