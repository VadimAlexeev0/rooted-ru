import { addEventListener } from "@react-native-community/netinfo";
import { createApiClient } from "@rooted-ru/client/api";
import {
  focusManager,
  onlineManager,
  QueryClient,
} from "@tanstack/react-query";
import { fetch as nativeFetch } from "expo/fetch";
import { AppState, Platform } from "react-native";

import { authClient, keepSessionCache } from "@/lib/auth-client";

import { ENV } from "../src/env";

export const queryClient = new QueryClient();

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

// A static import: in a production bundle, import() asks for a split chunk,
// which Expo Go can't fetch, so every call failed.
async function expoFetch(request: Request, init?: RequestInit) {
  return nativeFetch(request.url, {
    body: await request.blob(),
    headers: request.headers,
    method: request.method,
    signal: request.signal,
    ...init,
  });
}

export const { client, orpc } = createApiClient({
  async fetch(request, init) {
    const response = await expoFetch(request, {
      ...init,
      // Better Auth Expo forwards the session cookie manually on native.
      credentials: Platform.OS === "web" ? "include" : "omit",
    });
    if (Platform.OS !== "web") {
      await keepSessionCache(response.headers.get("set-cookie"));
    }
    return response;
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
