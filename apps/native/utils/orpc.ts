import { addEventListener } from "@react-native-community/netinfo";
import { createApiClient } from "@rooted-ru/client/api";
import {
  focusManager,
  onlineManager,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";
import { AppState, Platform } from "react-native";

import { authClient } from "@/lib/auth-client";

import { ENV } from "../src/env";

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      console.log(error);
    },
  }),
});

// React Query pauses and resumes on the phone's real connection, and
// refetches when the app comes back to the foreground (a new day's Today).
onlineManager.setEventListener((setOnline) =>
  addEventListener((state) => {
    setOnline(state.isConnected !== false);
  })
);
focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener("change", (status) => {
    setFocused(status === "active");
  });
  return () => subscription.remove();
});

async function expoFetch(request: Request, init?: RequestInit) {
  const { fetch } = await import("expo/fetch");

  return fetch(request.url, {
    body: await request.blob(),
    headers: request.headers,
    method: request.method,
    signal: request.signal,
    ...init,
  });
}

export const { client, orpc } = createApiClient({
  fetch(request, init) {
    return expoFetch(request, {
      ...init,
      // Better Auth Expo forwards the session cookie manually on native.
      credentials: Platform.OS === "web" ? "include" : "omit",
    });
  },
  async headers() {
    if (Platform.OS === "web") {
      return {};
    }
    const cookies = await authClient.getCookie();
    return cookies ? { Cookie: cookies } : {};
  },
  url: ENV.EXPO_PUBLIC_SERVER_URL,
});

/** The learner's IANA time zone; Today and sessions are counted in it. */
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
