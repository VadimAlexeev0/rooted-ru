import { router } from "expo-router";
import { cn } from "heroui-native";
import { ChevronLeft } from "lucide-react-native";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import type { RefreshControlProps } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "./icon-button";

/** Height of the bar that holds back, actions and the compact title. */
const BAR = 48;

export function goBack() {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace("/today");
}

/**
 * Every screen's frame (the deck redesign): a large title that scrolls with
 * the content and hands over to a compact title in the bar, a round back
 * button on pushed screens, and actions on the right. The bar's ground and
 * hairline fade in once content scrolls under it. A focused field scrolls
 * clear of the keyboard.
 */
export function Screen({
  actions,
  back = false,
  children,
  className,
  eyebrow,
  inTabs = false,
  refreshControl,
  title,
}: {
  title?: string;
  eyebrow?: string;
  back?: boolean;
  actions?: ReactNode;
  /** Tab screens sit above the tab bar, so they skip the bottom inset. */
  inTabs?: boolean;
  className?: string;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const y = useSharedValue(0);
  const titleEnd = useSharedValue(64);
  const onScroll = useAnimatedScrollHandler((event) => {
    y.set(event.contentOffset.y);
  });
  const ground = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [0, 16], [0, 1], Extrapolation.CLAMP),
  }));
  const compact = useAnimatedStyle(() => ({
    opacity: interpolate(
      y.value,
      [titleEnd.value - 22, titleEnd.value - 6],
      [0, 1],
      Extrapolation.CLAMP
    ),
  }));
  // Pulling down past the top lets the large title swell a little, as on iOS.
  const large = useAnimatedStyle(() => ({
    transform: [
      {
        scale: interpolate(y.value, [-120, 0], [1.08, 1], Extrapolation.CLAMP),
      },
    ],
  }));

  return (
    <View className="bg-background flex-1">
      <KeyboardAwareScrollView
        bottomOffset={24}
        contentContainerStyle={{
          flexGrow: 1,
          paddingBottom: (inTabs ? 0 : insets.bottom) + 32,
          paddingTop: insets.top + BAR,
        }}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        refreshControl={refreshControl}
        scrollEventThrottle={16}
      >
        {title ? (
          <Animated.View
            className="gap-0.5 px-5 pb-1"
            onLayout={(event) => {
              const { height, y: top } = event.nativeEvent.layout;
              titleEnd.set(top + height - insets.top - BAR);
            }}
            style={[large, { transformOrigin: "left center" }]}
          >
            {eyebrow ? (
              <Text className="text-muted-foreground font-sans-medium text-[15px]">
                {eyebrow}
              </Text>
            ) : null}
            <Text
              accessibilityRole="header"
              className="text-foreground font-sans-semibold text-[34px] leading-[41px] tracking-[-0.6px]"
            >
              {title}
            </Text>
          </Animated.View>
        ) : null}
        <View className={cn("gap-7 px-5 pt-5", className)}>{children}</View>
      </KeyboardAwareScrollView>

      <View
        className="absolute inset-x-0 top-0"
        pointerEvents="box-none"
        style={{ height: insets.top + BAR }}
      >
        <Animated.View
          className="bg-background border-border absolute inset-0 border-b"
          pointerEvents="none"
          style={[ground, { borderBottomWidth: 0.5 }]}
        />
        <View
          className="absolute inset-x-0 bottom-0 flex-row items-center justify-between px-4"
          pointerEvents="box-none"
          style={{ height: BAR }}
        >
          {back ? (
            <IconButton
              icon={ChevronLeft}
              label="Back"
              onPress={goBack}
              size={20}
            />
          ) : (
            <View />
          )}
          {title ? (
            <Animated.Text
              className="text-foreground font-sans-semibold absolute inset-x-16 text-center text-[17px]"
              numberOfLines={1}
              pointerEvents="none"
              style={compact}
            >
              {title}
            </Animated.Text>
          ) : null}
          <View className="flex-row items-center gap-2">{actions}</View>
        </View>
      </View>
    </View>
  );
}
