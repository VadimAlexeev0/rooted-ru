import { Button } from "@rooted-ru/ui/components/button";
import {
  Link,
  createFileRoute,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { useState } from "react";

import { Wordmark } from "@/components/wordmark";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const session = await authClient.getSession();
    if (session.data) {
      throw redirect({ to: "/today" });
    }
  },
  component: Welcome,
  ssr: false,
});

/** Welcome: studying within a minute, no account needed (product spec §7.1). */
function Welcome() {
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);

  const start = async () => {
    setStarting(true);
    const result = await authClient.signIn.anonymous();
    if (result.error) {
      setStarting(false);
      return;
    }
    await navigate({ to: "/today" });
  };

  return (
    <main className="mx-auto grid min-h-svh max-w-md content-center gap-10 px-6 py-12 text-center">
      <div className="grid justify-items-center gap-4">
        <Wordmark className="scale-150" />
        <p className="font-headword text-2xl/9">
          A few minutes a day, and the words stay.
        </p>
      </div>
      <div className="grid gap-3">
        <Button disabled={starting} onClick={start} size="xl">
          Start learning
        </Button>
        <Button
          nativeButton={false}
          render={<Link to="/login" />}
          variant="link"
        >
          I have an account
        </Button>
      </div>
    </main>
  );
}
