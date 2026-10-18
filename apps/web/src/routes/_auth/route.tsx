import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect } from "react";

import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/_auth")({
  ssr: false,
  component: AuthLayout,
  beforeLoad: async ({ location }) => {
    const session = await authClient.getSession();
    if (!session.data) {
      // Back to the same page after signing in again.
      throw redirect({
        search: { redirect: location.href },
        to: "/login",
      });
    }
    return { session };
  },
});

function AuthLayout() {
  const { session } = Route.useRouteContext();
  const user = session.data?.user;
  // Ties analytics to the learner.
  useEffect(() => {
    if (user) {
      analytics().identify(user.id);
    }
  }, [user]);
  return <Outlet />;
}
