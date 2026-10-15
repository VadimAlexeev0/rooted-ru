import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect } from "react";

import { analytics } from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/_auth")({
  ssr: false,
  component: AuthLayout,
  beforeLoad: async () => {
    const session = await authClient.getSession();
    if (!session.data) {
      throw redirect({
        to: "/login",
      });
    }
    return { session };
  },
});

function AuthLayout() {
  const { session } = Route.useRouteContext();
  const user = session.data?.user;
  // Ties analytics to the learner (anonymous learners included).
  useEffect(() => {
    if (user) {
      analytics().identify(user.id, { anonymous: user.isAnonymous === true });
    }
  }, [user]);
  return <Outlet />;
}
