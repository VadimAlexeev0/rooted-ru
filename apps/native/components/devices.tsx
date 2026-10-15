import { describeDevice, lastActive } from "@rooted-ru/client/account/devices";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Skeleton, useToast } from "heroui-native";
import { Laptop, Smartphone } from "lucide-react-native";
import { Pressable, Text } from "react-native";

import { Icon } from "@/components/ui/icon";
import { ListGroup, ListRow } from "@/components/ui/list";
import { authClient } from "@/lib/auth-client";
import { SESSIONS_KEY as SESSIONS } from "@/lib/settings-options";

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
  const { toast } = useToast();
  const { data: session } = authClient.useSession();
  const sessions = useQuery({
    queryFn: () => unwrap(authClient.listSessions()),
    queryKey: SESSIONS,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: SESSIONS });
  const onError = (error: Error) =>
    toast.show({ label: error.message, variant: "danger" });
  const revoke = useMutation({
    mutationFn: (token: string) => unwrap(authClient.revokeSession({ token })),
    onError,
    onSuccess: refresh,
  });
  const revokeOthers = useMutation({
    mutationFn: () => unwrap(authClient.revokeOtherSessions()),
    onError,
    onSuccess: async () => {
      await refresh();
      toast.show({
        label: "Signed out on every other device",
        variant: "success",
      });
    },
  });
  // "Active 2 hours ago" is relative to when the list was fetched.
  const now = new Date(sessions.dataUpdatedAt);
  const items = (sessions.data ?? []).toSorted(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  const others = items.filter((item) => item.id !== session?.session.id);

  if (sessions.isPending) {
    return <Skeleton className="h-32 w-full rounded-[16px]" />;
  }
  return (
    <ListGroup footer="Signing a device out ends its session there; your words stay with your account.">
      {items.map((item) => {
        const name = describeDevice(item.userAgent);
        const current = item.id === session?.session.id;
        const glyph = /app|iOS|Android/u.test(name) ? Smartphone : Laptop;
        return (
          <ListRow
            detail={current ? "This device" : lastActive(item.updatedAt, now)}
            key={item.id}
            label={name}
            leading={
              <Icon
                colorClassName="accent-muted-foreground"
                icon={glyph}
                size={22}
              />
            }
            value={
              current ? null : (
                <Pressable
                  accessibilityLabel={`Sign out on ${name}`}
                  accessibilityRole="button"
                  className="active:opacity-60"
                  disabled={revoke.isPending}
                  hitSlop={10}
                  onPress={() => revoke.mutate(item.token)}
                >
                  <Text className="text-forgot font-sans-medium text-[15px]">
                    Sign out
                  </Text>
                </Pressable>
              )
            }
          />
        );
      })}
      {others.length > 1 ? (
        <ListRow
          label="Sign out everywhere else"
          onPress={() => revokeOthers.mutate()}
          tone="danger"
        />
      ) : null}
    </ListGroup>
  );
}
