import {
  expoClient,
  getSetCookie,
  parseSetCookieHeader,
  storageAdapter,
} from "@better-auth/expo/client";
import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

import { ENV } from "../src/env";

const scheme = Constants.expoConfig?.scheme as string;

export const authClient = createAuthClient({
  baseURL: ENV.EXPO_PUBLIC_SERVER_URL,
  plugins: [
    // Keeps the session cookie in SecureStore and forwards it on native.
    expoClient({
      scheme,
      storage: SecureStore,
      storagePrefix: scheme,
    }),
    // Sign-in asks for the code itself (components/two-factor-step.tsx).
    twoFactorClient(),
  ],
});

// Where expoClient keeps its cookies. Writes through the same SecureStore
// queue behind its own.
const cookieStore = storageAdapter(SecureStore);
const COOKIE_KEY = `${scheme}_cookie`;

/**
 * Keeps the session cache cookie an API response renewed (packages/auth,
 * cookieCache), so the next calls skip the server's session lookup. Only
 * the cache: a cleared session token is left for the auth client to find,
 * so a lost session still ends in Reconnect rather than a sign-out.
 */
export async function keepSessionCache(setCookie: string | null) {
  if (!setCookie) {
    return;
  }
  const cache = [...parseSetCookieHeader(setCookie)].filter(([name]) =>
    name.includes("session_data")
  );
  if (cache.length === 0) {
    return;
  }
  const stored = await cookieStore.getItemAsync(COOKIE_KEY);
  // Signed out meanwhile: there's no session to cache.
  if (!stored?.includes("session_token")) {
    return;
  }
  let next = stored;
  for (const [name, cookie] of cache) {
    next = getSetCookie(
      `${name}=${cookie.value}; Max-Age=${cookie["max-age"] ?? 0}`,
      next
    );
  }
  await cookieStore.setItemAsync(COOKIE_KEY, next);
}
