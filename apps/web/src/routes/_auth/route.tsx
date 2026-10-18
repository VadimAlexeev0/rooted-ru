import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect } from "react";

import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { offlineStore } from "@/lib/offline";

export const Route = createFileRoute("/_auth")({
  ssr: false,
  component: AuthLayout,
  beforeLoad: async ({ location }) => {
    // Offline the session can't be checked, and fetching it throws. A
    // learner with offline study on still gets in to study from the pack;
    // anything that needs the server says it's offline.
    const session = await authClient.getSession().catch(() => null);
    if (!session) {
      const offline = await offlineStore.read();
      if (offline.pack) {
        return { session: { data: null, error: null } };
      }
      throw redirect({ search: { redirect: location.href }, to: "/login" });
    }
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
