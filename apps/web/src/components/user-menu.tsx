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
import { ChevronDown } from "lucide-react";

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
      <DropdownMenuTrigger
        render={<Button className="gap-1.5" variant="ghost" />}
      >
        <span className="max-w-32 truncate">
          {session.user.name || "Account"}
        </span>
        <ChevronDown aria-hidden className="text-muted-foreground size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="bg-card w-auto max-w-72 min-w-56 p-1"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="grid gap-0.5 px-2 py-2">
            {session.user.name ? (
              <span className="text-foreground truncate text-sm font-medium">
                {session.user.name}
              </span>
            ) : null}
            <span className="truncate" title={session.user.email}>
              {session.user.email}
            </span>
          </DropdownMenuLabel>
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
