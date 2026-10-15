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
import { HeroUINativeProvider } from "heroui-native";
import { useEffect, useMemo } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useCSSVariable, useUniwind } from "uniwind";

import { AppThemeProvider } from "@/contexts/app-theme-context";
import { restoreAppearance } from "@/lib/appearance";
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
  return useMemo(() => {
    const base = theme === "dark" ? DarkTheme : DefaultTheme;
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
    void restoreAppearance();
  }, []);

  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) {
    return null;
  }

  const signedIn = Boolean(session);
  // Signed-in screens come first: when a guard flips, the router lands on
  // the first screen still available (Today after signing in, Welcome after
  // signing out).
  return (
    <ThemeProvider value={navigationTheme}>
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
          <AppThemeProvider>
            <HeroUINativeProvider>
              <Screens />
            </HeroUINativeProvider>
          </AppThemeProvider>
        </KeyboardProvider>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );
}
