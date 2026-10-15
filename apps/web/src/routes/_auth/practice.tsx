import { createFileRoute } from "@tanstack/react-router";

import { MatchGame } from "@/components/practice/match-game";

export const Route = createFileRoute("/_auth/practice")({
  component: MatchGame,
});
