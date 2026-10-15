import type { ReactNode } from "react";
import { Text, View } from "react-native";

/** A large screen title with an optional line above it and actions beside. */
export function ScreenTitle({
  actions,
  eyebrow,
  title,
}: {
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
}) {
  return (
    <View className="flex-row items-end justify-between gap-4">
      <View className="min-w-0 flex-1 gap-0.5">
        {eyebrow ? (
          <Text className="text-muted-foreground font-sans-medium text-sm">
            {eyebrow}
          </Text>
        ) : null}
        <Text
          accessibilityRole="header"
          className="font-sans-semibold text-foreground text-[32px] leading-[38px] tracking-tight"
        >
          {title}
        </Text>
      </View>
      {actions}
    </View>
  );
}

/** A quiet label over a group of content. */
export function SectionLabel({
  action,
  children,
}: {
  children: string;
  action?: ReactNode;
}) {
  return (
    <View className="flex-row items-center justify-between px-1">
      <Text
        accessibilityRole="header"
        className="text-muted-foreground font-sans-medium text-[13px] tracking-wide"
      >
        {children}
      </Text>
      {action}
    </View>
  );
}
