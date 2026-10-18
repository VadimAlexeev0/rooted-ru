import { leaveOffline } from "@rooted-ru/client/offline/store";
import { useOnline } from "@rooted-ru/client/online";
import { Button } from "@rooted-ru/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@rooted-ru/ui/components/dropdown-menu";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Link, useNavigate } from "@tanstack/react-router";

import { authClient } from "@/lib/auth-client";
import { offlineStore } from "@/lib/offline";
import { client } from "@/utils/orpc";

export default function UserMenu() {
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const online = useOnline();

  if (isPending) {
    return <Skeleton className="h-9 w-24" />;
  }

  if (!session) {
    // Offline the session can't be checked; studying offline still works.
    if (!online) {
      return null;
    }
    return (
      <Button
        nativeButton={false}
        render={<Link to="/login" />}
        variant="outline"
      >
        Sign in
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        {session.user.name || "Account"}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="bg-card">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{session.user.email}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => navigate({ to: "/settings" })}>
            Settings
          </DropdownMenuItem>
          {session.user.role === "admin" ? (
            <DropdownMenuItem onClick={() => navigate({ to: "/admin" })}>
              Admin
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onClick={async () => {
              await leaveOffline(client, offlineStore);
              void authClient.signOut({
                fetchOptions: {
                  onSuccess: () => {
                    void navigate({ to: "/" });
                  },
                },
              });
            }}
            variant="destructive"
          >
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
