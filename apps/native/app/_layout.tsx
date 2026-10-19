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
  router,
  SplashScreen,
  Stack,
  ThemeProvider,
  useSegments,
} from "expo-router";
import type { ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { HeroUINativeProvider } from "heroui-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useCSSVariable, useUniwind } from "uniwind";

import {
  analytics,
  restoreAnalyticsChoice,
  trackScreen,
} from "@/lib/analytics";
import { isDarkTheme, restoreAppearance } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { useOnboardingActive } from "@/lib/onboarding-session";
import { onReminderTap } from "@/lib/reminders";
import { queryClient } from "@/utils/orpc";

void SplashScreen.preventAutoHideAsync();
void restoreAnalyticsChoice();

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
  // The splash waits for fonts and the first session check only. Later
  // checks (signing in or out) leave the navigator mounted, or every screen
  // would remount and lose its state.
  const [booted, setBooted] = useState(false);
  // The saved light or dark mode applies before the splash lifts, or a
  // dark-mode learner sees a flash of light first.
  const [themed, setThemed] = useState(false);
  const ready = booted || (fontsLoaded && !isPending && themed);
  if (ready && !booted) {
    setBooted(true);
  }
  const [settledSignedIn, setSettledSignedIn] = useState(false);
  if (!isPending && settledSignedIn !== Boolean(session)) {
    setSettledSignedIn(Boolean(session));
  }
  // Onboarding signs the learner in at its end; Welcome stays allowed until
  // it hands over, so the guard flip doesn't move the router.
  const onboarding = useOnboardingActive();
  const navigationTheme = useNavigationTheme();

  useEffect(() => {
    let stop: (() => void) | undefined;
    const restore = async () => {
      try {
        stop = await restoreAppearance();
      } catch {
        // The system's light or dark mode stays.
      }
      setThemed(true);
    };
    void restore();
    return () => stop?.();
  }, []);

  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync();
    }
  }, [ready]);

  // One screen view per route, by its pattern so words aren't in the name.
  const segments = useSegments();
  const route = `/${segments.filter((part) => !part.startsWith("(")).join("/")}`;
  useEffect(() => {
    trackScreen(route);
  }, [route]);

  // Ties analytics to the learner, and forgets them on sign-out.
  const userId = session?.user.id;
  // Another learner's cached Today must never show: drop the cache when the
  // account changes (not on the first sign-in, which onboarding pre-fills).
  const lastUser = useRef(userId);
  useEffect(() => {
    if (isPending) {
      return;
    }
    if (lastUser.current && lastUser.current !== userId) {
      queryClient.clear();
    }
    lastUser.current = userId;
  }, [isPending, userId]);

  useEffect(() => {
    if (userId) {
      analytics.identify(userId);
    } else if (!isPending) {
      analytics.reset();
    }
  }, [isPending, userId]);

  // A tapped reminder opens Today, which opens the round.
  const ringing = ready && Boolean(userId);
  useEffect(() => {
    if (!ringing) {
      return;
    }
    let stop: (() => void) | null = null;
    const listen = async () => {
      stop = await onReminderTap(() => {
        router.navigate({
          params: { round: String(Date.now()) },
          pathname: "/today",
        });
      });
    };
    void listen();
    return () => stop?.();
  }, [ringing]);

  if (!ready) {
    return null;
  }

  // While a check is in flight, keep the last settled answer.
  const signedIn = isPending ? settledSignedIn : Boolean(session);
  // Signed-in screens come first: when a guard flips, the router lands on
  // the first screen still available (Today after signing in, Welcome after
  // signing out).
  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={navigationTheme.dark ? "light" : "dark"} />
      <Stack screenOptions={{ headerShadowVisible: false }}>
        {/* Each guard names where it sends a learner it turns away: the
            stack has no anchor, and Expo Router 58 shows the 404 without. */}
        <Stack.Protected guard={signedIn} redirectTo="/">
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
            name="practice/index"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="practice/[mode]"
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="premium"
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen name="words/[slug]" options={{ headerShown: false }} />
          <Stack.Screen name="stage/[stage]" options={{ headerShown: false }} />
          <Stack.Screen name="sets/[slug]" options={{ headerShown: false }} />
          <Stack.Screen
            name="settings/index"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="settings/[option]"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="settings/devices"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="settings/delete-account"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="alphabet/index"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="alphabet/[lesson]"
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen name="report" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn || onboarding} redirectTo="/today">
          <Stack.Screen name="index" options={{ headerShown: false }} />
        </Stack.Protected>
        {/* Outside the guards: onboarding signs the learner in at its end,
            and must not be swapped out when that happens. */}
        <Stack.Screen
          name="onboarding"
          options={{
            animation: "fade_from_bottom",
            gestureEnabled: false,
            headerShown: false,
          }}
        />
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}

/**
 * Any screen that throws lands here. It renders outside the app's
 * providers, so it uses plain views.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    analytics.captureException(error, "screen");
  }, [error]);
  return (
    <View className="bg-background flex-1 items-center justify-center gap-3 px-6">
      <Text
        accessibilityRole="header"
        className="font-headword text-foreground text-center text-[32px] leading-[44px]"
      >
        Something went wrong.
      </Text>
      <Text className="text-muted-foreground text-center font-sans text-[17px] leading-[24px]">
        Your progress is safe. Try again, and if it keeps happening, restart the
        app.
      </Text>
      <Pressable
        accessibilityRole="button"
        className="bg-primary mt-4 rounded-[14px] px-6 py-3"
        onPress={() => {
          void retry();
        }}
      >
        <Text className="text-primary-foreground font-sans-semibold text-[17px]">
          Try again
        </Text>
      </Pressable>
    </View>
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
