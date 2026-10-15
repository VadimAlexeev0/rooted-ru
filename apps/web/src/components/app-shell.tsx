import { Button } from "@rooted-ru/ui/components/button";
import { Link } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import type { ReactNode } from "react";

import UserMenu from "./user-menu";
import { Wordmark } from "./wordmark";

const NAV = [
  { label: "Today", to: "/today" },
  { label: "Words", to: "/words" },
  { label: "Progress", to: "/progress" },
] as const;

/** Learner pages: a quiet top bar and a centred column (max 720 px). */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh">
      <header className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-5">
          <Link aria-label="Today" to="/today">
            <Wordmark short />
          </Link>
          <nav aria-label="Main">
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
            nativeButton={false}
            render={<Link to="/settings" />}
            size="icon"
            variant="ghost"
          >
            <Settings />
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 sm:px-6" id="main">
        {children}
      </main>
    </div>
  );
}
