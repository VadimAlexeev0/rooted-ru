import { expoClient } from "@better-auth/expo/client";
import { anonymousClient } from "better-auth/client/plugins";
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
    anonymousClient(),
  ],
});
