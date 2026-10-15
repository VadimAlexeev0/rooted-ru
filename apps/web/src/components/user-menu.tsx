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

export default function UserMenu() {
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();

  if (isPending) {
    return <Skeleton className="h-9 w-24" />;
  }

  if (!session) {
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

  // A guest keeps their progress by creating an account (it moves over).
  if (session.user.isAnonymous) {
    return (
      <Button
        nativeButton={false}
        render={<Link search={{ mode: "signup" }} to="/login" />}
        className="rounded-full"
        size="sm"
        variant="outline"
      >
        <span className="sm:hidden">Save progress</span>
        <span className="hidden sm:inline">Save your progress</span>
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        {session.user.name}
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
            onClick={() => {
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
