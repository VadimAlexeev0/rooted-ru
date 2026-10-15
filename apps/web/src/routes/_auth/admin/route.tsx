import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/_auth/admin")({
  // A convenience only: every admin procedure checks the role on the server.
  beforeLoad: async () => {
    const session = await authClient.getSession();
    if (session.data?.user.role !== "admin") {
      throw redirect({ to: "/today" });
    }
  },
  component: Outlet,
});
