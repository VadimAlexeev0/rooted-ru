import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import UserMenu from "./user-menu";
import { Wordmark } from "./wordmark";

/** Learner pages: a quiet top bar and a centred column (max 720 px). */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
        <Link aria-label="Today" to="/today">
          <Wordmark />
        </Link>
        <UserMenu />
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 sm:px-6">{children}</main>
    </div>
  );
}
