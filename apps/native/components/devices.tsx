import { describeDevice, lastActive } from "@rooted-ru/client/account/devices";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Skeleton, useToast } from "heroui-native";
import { Laptop, Smartphone } from "lucide-react-native";
import { Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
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
    return <Skeleton className="h-24 w-full rounded-xl" />;
  }
  return (
    <View className="gap-4">
      {items.map((item) => {
        const name = describeDevice(item.userAgent);
        const current = item.id === session?.session.id;
        const Glyph = /app|iOS|Android/u.test(name) ? Smartphone : Laptop;
        return (
          <View className="flex-row items-center gap-3" key={item.id}>
            <Icon
              colorClassName="accent-muted-foreground"
              icon={Glyph}
              size={22}
            />
            <View className="flex-1 gap-0.5">
              <Text
                className="text-foreground font-sans-medium text-[15px]"
                numberOfLines={1}
              >
                {name}
              </Text>
              <Text className="text-muted-foreground font-sans text-[13px]">
                {current ? "This device" : lastActive(item.updatedAt, now)}
              </Text>
            </View>
            {current ? null : (
              <Button
                accessibilityLabel={`Sign out on ${name}`}
                isDisabled={revoke.isPending}
                onPress={() => revoke.mutate(item.token)}
                size="sm"
                variant="ghost"
              >
                <Button.Label>Sign out</Button.Label>
              </Button>
            )}
          </View>
        );
      })}
      {others.length > 1 ? (
        <Button
          className="self-start"
          isDisabled={revokeOthers.isPending}
          onPress={() => revokeOthers.mutate()}
          variant="outline"
        >
          <Button.Label>Sign out everywhere else</Button.Label>
        </Button>
      ) : null}
    </View>
  );
}
