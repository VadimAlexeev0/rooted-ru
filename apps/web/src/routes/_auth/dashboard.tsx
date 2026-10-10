import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/dashboard")({
  component: RouteComponent,
});

function RouteComponent() {
  const me = useQuery(orpc.me.queryOptions());

  if (!me.data) {
    return null;
  }

  return (
    <div className="container mx-auto max-w-3xl px-4 py-6">
      <h1 className="mb-2 text-2xl font-semibold">Dashboard</h1>
      <p>
        {me.data.isAnonymous
          ? "You are studying without an account. Sign up to keep your progress."
          : `Signed in as ${me.data.email}`}
      </p>
    </div>
  );
}
