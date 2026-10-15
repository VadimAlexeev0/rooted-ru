import { createApiClient } from "@rooted-ru/client/api";
import { QueryCache, QueryClient } from "@tanstack/react-query";
import { Platform } from "react-native";

import { authClient } from "@/lib/auth-client";

import { ENV } from "../src/env";

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      console.log(error);
    },
  }),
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
