import { Button } from "@rooted-ru/ui/components/button";
import { cn } from "@rooted-ru/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { BookOpen, ChartNoAxesColumn, Settings, Sun } from "lucide-react";
import type { ReactNode } from "react";

import { SkipLink } from "./skip-link";
import UserMenu from "./user-menu";
import { Wordmark } from "./wordmark";

const NAV = [
  { icon: Sun, label: "Today", to: "/today" },
  { icon: BookOpen, label: "Words", to: "/words" },
  { icon: ChartNoAxesColumn, label: "Progress", to: "/progress" },
] as const;

/**
 * Learner pages: a quiet top bar and a centred column. Pages laid out in
 * columns on desktops ask for the wide one (max 1152 px); lists and forms
 * keep a reading width (720 px). On phones the sections move to a bottom
 * tab bar, like the native app.
 */
export function AppShell({
  children,
  wide = false,
}: {
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="min-h-svh">
      <SkipLink />
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-5">
          <Link aria-label="Today" to="/today">
            <Wordmark short />
          </Link>
          <nav aria-label="Main" className="hidden sm:block">
            <ul className="flex gap-1">
              {NAV.map((item) => (
                <li key={item.to}>
                  <Link
                    activeProps={{
                      "aria-current": "page",
                      className: "bg-muted text-foreground",
                    }}
                    className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-md px-3 py-1.5 text-sm font-medium outline-none focus-visible:ring-2"
                    to={item.to}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <UserMenu />
          <Button
            aria-label="Settings"
            className="rounded-full"
            nativeButton={false}
            render={<Link to="/settings" />}
            size="icon"
            variant="ghost"
          >
            <Settings />
          </Button>
        </div>
      </header>
      <main
        className={cn(
          "mx-auto px-4 pb-28 outline-none sm:px-6 sm:pb-16",
          wide ? "max-w-6xl" : "max-w-3xl"
        )}
        id="main"
        tabIndex={-1}
      >
        {children}
      </main>
      <nav
        aria-label="Sections"
        className="bg-background/95 border-border fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
      >
        <ul className="mx-auto grid max-w-md grid-cols-3">
          {NAV.map(({ icon: Icon, label, to }) => (
            <li key={to}>
              <Link
                activeProps={{
                  "aria-current": "page",
                  className: "text-primary",
                }}
                className="text-muted-foreground focus-visible:ring-ring/50 flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset"
                to={to}
              >
                <Icon aria-hidden className="size-6" strokeWidth={1.75} />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
