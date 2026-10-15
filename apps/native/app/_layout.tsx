import "@/lib/polyfills";
import "@/global.css";
import {
  GolosText_400Regular,
  GolosText_500Medium,
  GolosText_600SemiBold,
} from "@expo-google-fonts/golos-text";
import {
  Literata_400Regular,
  Literata_500Medium,
  Literata_600SemiBold,
} from "@expo-google-fonts/literata";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import {
  DarkTheme,
  DefaultTheme,
  SplashScreen,
  Stack,
  ThemeProvider,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { HeroUINativeProvider } from "heroui-native";
import { useEffect, useMemo } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useCSSVariable, useUniwind } from "uniwind";

import { analytics } from "@/lib/analytics";
import { isDarkTheme, restoreAppearance } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { queryClient } from "@/utils/orpc";

void SplashScreen.preventAutoHideAsync();

/** Headers and screen backgrounds in the Forest palette, light or dark. */
function useNavigationTheme() {
  const { theme } = useUniwind();
  const [background, card, text, border, primary] = useCSSVariable([
    "--background",
    "--background",
    "--foreground",
    "--border",
    "--accent",
  ]);
  // The window behind every screen (and under the status bar) is birch,
  // not the platform white.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(String(background));
  }, [background]);
  return useMemo(() => {
    const base = isDarkTheme(theme) ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: String(background),
        border: String(border),
        card: String(card),
        primary: String(primary),
        text: String(text),
      },
    };
  }, [theme, background, card, text, border, primary]);
}

function Screens() {
  const { data: session, isPending } = authClient.useSession();
  const [fontsLoaded] = useFonts({
    GolosText_400Regular,
    GolosText_500Medium,
    GolosText_600SemiBold,
    Literata_400Regular,
    Literata_500Medium,
    Literata_600SemiBold,
  });
  const ready = fontsLoaded && !isPending;
  const navigationTheme = useNavigationTheme();

  useEffect(() => {
    let stop: (() => void) | undefined;
    const restore = async () => {
      stop = await restoreAppearance();
    };
    void restore();
    return () => stop?.();
  }, []);

  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync();
    }
  }, [ready]);

  // Ties analytics to the learner, and forgets them on sign-out.
  const userId = session?.user.id;
  const anonymous = session?.user.isAnonymous === true;
  useEffect(() => {
    if (userId) {
      analytics.identify(userId, { anonymous });
    } else if (!isPending) {
      analytics.reset();
    }
  }, [anonymous, isPending, userId]);

  if (!ready) {
    return null;
  }

  const signedIn = Boolean(session);
  // Signed-in screens come first: when a guard flips, the router lands on
  // the first screen still available (Today after signing in, Welcome after
  // signing out).
  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={navigationTheme.dark ? "light" : "dark"} />
      <Stack screenOptions={{ headerShadowVisible: false }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="study"
            options={{
              gestureEnabled: false,
              headerShown: false,
              presentation: "fullScreenModal",
            }}
          />
          <Stack.Screen
            name="practice"
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="onboarding"
            options={{ gestureEnabled: false, headerShown: false }}
          />
          <Stack.Screen name="words/[slug]" options={{ title: "" }} />
          <Stack.Screen name="stage/[stage]" options={{ title: "" }} />
          <Stack.Screen name="sets/[slug]" options={{ title: "" }} />
          <Stack.Screen name="settings" options={{ title: "Settings" }} />
          <Stack.Screen name="alphabet" options={{ title: "The alphabet" }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Screen name="login" options={{ title: "" }} />
      </Stack>
    </ThemeProvider>
  );
}

export default function Layout() {
  return (
    <QueryClientProvider client={queryClient}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardProvider>
          <HeroUINativeProvider>
            <Screens />
          </HeroUINativeProvider>
        </KeyboardProvider>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );
}
