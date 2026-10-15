import { describeDevice, lastActive } from "@rooted-ru/client/account/devices";
import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Laptop, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

const SESSIONS = ["auth", "sessions"] as const;

async function unwrap<T>(
  call: Promise<{ data: T | null; error: { message?: string } | null }>
): Promise<T> {
  const { data, error } = await call;
  if (error || data === null) {
    throw new Error(error?.message ?? "Something went wrong");
  }
  return data;
}

/** Where this account is signed in; sign out of any other device. */
export function Devices() {
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const sessions = useQuery({
    queryFn: () => unwrap(authClient.listSessions()),
    queryKey: SESSIONS,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: SESSIONS });
  const revoke = useMutation({
    mutationFn: (token: string) => unwrap(authClient.revokeSession({ token })),
    onError: (error) => toast.error(error.message),
    onSuccess: refresh,
  });
  const revokeOthers = useMutation({
    mutationFn: () => unwrap(authClient.revokeOtherSessions()),
    onError: (error) => toast.error(error.message),
    onSuccess: async () => {
      await refresh();
      toast.success("Signed out on every other device");
    },
  });
  // "Active 2 hours ago" is relative to when the list was fetched.
  const now = new Date(sessions.dataUpdatedAt);
  const items = (sessions.data ?? []).toSorted(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  const others = items.filter((item) => item.id !== session?.session.id);

  return (
    <div className="grid gap-3">
      {sessions.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {items.length > 0 ? (
        <ul className="divide-y rounded-xl border">
          {items.map((item) => {
            const name = describeDevice(item.userAgent);
            const current = item.id === session?.session.id;
            const Icon = /app|iOS|Android/u.test(name) ? Smartphone : Laptop;
            return (
              <li className="flex items-center gap-3 px-4 py-3" key={item.id}>
                <Icon
                  aria-hidden
                  className="text-muted-foreground size-5 shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{name}</span>
                  <span className="text-muted-foreground block text-sm">
                    {current ? "This device" : lastActive(item.updatedAt, now)}
                  </span>
                </span>
                {current ? null : (
                  <Button
                    aria-label={`Sign out on ${name}`}
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(item.token)}
                    size="sm"
                    variant="ghost"
                  >
                    Sign out
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      {others.length > 1 ? (
        <Button
          className="justify-self-start"
          disabled={revokeOthers.isPending}
          onClick={() => revokeOthers.mutate()}
          variant="outline"
        >
          Sign out everywhere else
        </Button>
      ) : null}
    </div>
  );
}
