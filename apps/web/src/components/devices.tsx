import { describeDevice, lastActive } from "@rooted-ru/client/account/devices";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Laptop, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { LoadNotice } from "@/components/load-notice";
import { authClient } from "@/lib/auth-client";

import { ListGroup, ListRow } from "./list";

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

  if (sessions.isError) {
    return <LoadNotice compact query={sessions} />;
  }
  if (sessions.isPending) {
    return <Skeleton className="h-[120px] w-full rounded-2xl" />;
  }
  return (
    <ListGroup
      footer={
        others.length > 1 ? (
          <button
            className="text-primary font-medium hover:underline disabled:opacity-50"
            disabled={revokeOthers.isPending}
            onClick={() => revokeOthers.mutate()}
            type="button"
          >
            Sign out everywhere else
          </button>
        ) : (
          "Everywhere you’re signed in to this account."
        )
      }
      header="Devices"
    >
      {items.map((item) => {
        const name = describeDevice(item.userAgent);
        const current = item.id === session?.session.id;
        const Icon = /app|iOS|Android/u.test(name) ? Smartphone : Laptop;
        return (
          <ListRow
            accessory={
              current ? null : (
                <button
                  aria-label={`Sign out on ${name}`}
                  className="text-primary hover:bg-primary/10 focus-visible:ring-ring/50 rounded-full px-3 py-1.5 text-[15px] font-medium outline-none focus-visible:ring-2 disabled:opacity-50"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(item.token)}
                  type="button"
                >
                  Sign out
                </button>
              )
            }
            detail={current ? "This device" : lastActive(item.updatedAt, now)}
            key={item.id}
            label={name}
            leading={
              <Icon
                aria-hidden
                className="text-muted-foreground size-5 shrink-0"
              />
            }
          />
        );
      })}
    </ListGroup>
  );
}
