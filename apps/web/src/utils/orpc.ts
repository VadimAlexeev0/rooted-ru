import { createApiClient } from "@rooted-ru/client/api";
import { isPremiumRequired } from "@rooted-ru/client/billing/gate";
import { QueryCache, QueryClient, onlineManager } from "@tanstack/react-query";
import { toast } from "sonner";

import { ENV } from "../env.public";

export function createQueryClient() {
  // React Query assumes a connection until the browser says otherwise; a
  // page opened offline (from the service worker) knows from the start.
  if (typeof navigator !== "undefined") {
    onlineManager.setOnline(navigator.onLine);
  }
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 60 * 1000 } },
    queryCache: new QueryCache({
      onError: (error, query) => {
        // A Premium refusal is shown in place, as the paywall's way in;
        // offline, the page says so itself.
        if (isPremiumRequired(error) || !onlineManager.isOnline()) {
          return;
        }
        toast.error(`Error: ${error.message}`, {
          action: {
            label: "retry",
            onClick: () => {
              query.invalidate();
            },
          },
        });
      },
    }),
  });
}

// The session cookie lives on the API's domain, so every call sends it.
export const { client, orpc } = createApiClient({
  fetch: (request, init) => fetch(request, { ...init, credentials: "include" }),
  url: ENV.VITE_SERVER_URL,
});

/** The learner's IANA time zone, for days, streaks and session expiry. */
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
