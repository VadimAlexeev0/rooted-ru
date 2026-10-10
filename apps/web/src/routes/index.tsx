import { Button } from "@rooted-ru/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { authClient } from "@/lib/auth-client";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/")({
  component: HomeComponent,
});

function getApiStatus(isLoading: boolean, isConnected: boolean): string {
  if (isLoading) {
    return "Checking…";
  }
  return isConnected ? "Connected" : "Unreachable";
}

// Scaffold page only: proves the API and auth work end to end. The real home
// and onboarding come from the product and design spec.
function HomeComponent() {
  const navigate = useNavigate();
  const healthCheck = useQuery(orpc.healthCheck.queryOptions());
  const { data: session, isPending } = authClient.useSession();
  const isConnected = healthCheck.data === "OK";

  const continueAnonymously = async () => {
    await authClient.signIn.anonymous();
    await navigate({ to: "/dashboard" });
  };

  return (
    <div className="container mx-auto grid max-w-3xl gap-6 px-4 py-6">
      <h1 className="text-2xl font-semibold">Rooted Russian</h1>
      <section className="rounded-lg border p-4">
        <h2 className="mb-2 font-medium">API</h2>
        <div className="flex items-center gap-2">
          <div
            className={`h-2 w-2 rounded-full ${isConnected ? "bg-green-500" : "bg-red-500"}`}
          />
          <span className="text-muted-foreground text-sm">
            {getApiStatus(healthCheck.isLoading, isConnected)}
          </span>
        </div>
      </section>
      {!isPending && !session ? (
        <Button
          className="justify-self-start"
          variant="outline"
          onClick={continueAnonymously}
        >
          Continue without an account
        </Button>
      ) : null}
    </div>
  );
}
