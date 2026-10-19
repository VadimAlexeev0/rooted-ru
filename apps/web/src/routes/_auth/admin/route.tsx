import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { TwoFactorSetup } from "@/components/admin/two-factor-setup";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/_auth/admin")({
  // A convenience only: every admin procedure checks the role and
  // two-factor sign-in on the server.
  beforeLoad: async () => {
    const session = await authClient.getSession();
    const user = session.data?.user;
    if (user?.role !== "admin") {
      throw redirect({ to: "/today" });
    }
    return { twoFactorEnabled: user.twoFactorEnabled === true };
  },
  component: AdminGate,
});

function AdminGate() {
  const { twoFactorEnabled } = Route.useRouteContext();
  return twoFactorEnabled ? <Outlet /> : <TwoFactorSetup />;
}
