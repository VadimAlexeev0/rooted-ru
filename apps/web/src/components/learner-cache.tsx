import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { authClient } from "@/lib/auth-client";

/**
 * Another learner's cached Today must never show: drops the query cache
 * when the signed-in account changes (signing out, signing in as someone
 * else), but not on the first load, which onboarding pre-fills.
 */
export function LearnerCache() {
  const queryClient = useQueryClient();
  const { data: session, isPending } = authClient.useSession();
  const userId = session?.user.id;
  const lastUser = useRef(userId);
  useEffect(() => {
    if (isPending) {
      return;
    }
    if (lastUser.current && lastUser.current !== userId) {
      queryClient.clear();
    }
    lastUser.current = userId;
  }, [isPending, queryClient, userId]);
  return null;
}
