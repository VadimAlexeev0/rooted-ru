import { cn } from "heroui-native";
import { ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "./icon";

const HAIRLINE = StyleSheet.hairlineWidth * 2;

/**
 * Grouped, inset rows (the iOS pattern): an optional header above, a white
 * group with hairlines between rows, and an optional footnote below.
 */
export function ListGroup({
  children,
  footer,
  header,
}: {
  header?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View className="gap-[7px]">
      {header ? (
        <Text
          accessibilityRole="header"
          className="text-muted-foreground font-sans-semibold px-4 text-[13px]"
        >
          {header}
        </Text>
      ) : null}
      {/* Each row draws a hairline above itself; pulling the rows up by one
          hairline tucks the first one under the group's clipped edge. */}
      <View className="bg-card overflow-hidden rounded-[16px]">
        <View style={{ marginTop: -HAIRLINE }}>{children}</View>
      </View>
      {typeof footer === "string" ? (
        <Text className="text-muted-foreground px-4 font-sans text-[13px] leading-[18px]">
          {footer}
        </Text>
      ) : (
        footer
      )}
    </View>
  );
}

type Tone = "default" | "primary" | "danger";

const TONE: Record<Tone, string> = {
  danger: "text-forgot",
  default: "text-foreground",
  primary: "text-primary",
};

/**
 * One row: label (and an optional detail line), a value on the right, and a
 * chevron when it leads somewhere. Pressable rows highlight on touch.
 */
export function ListRow({
  accessory,
  chevron,
  detail,
  label,
  leading,
  onPress,
  tone = "default",
  value,
}: {
  label: ReactNode;
  detail?: string;
  value?: ReactNode;
  leading?: ReactNode;
  accessory?: ReactNode;
  chevron?: boolean;
  tone?: Tone;
  onPress?: () => void;
}) {
  const body = (
    <View className="min-h-[50px] flex-row items-center gap-3 px-4 py-2.5">
      <View
        className="bg-border absolute top-0 right-0 left-4"
        style={{ height: HAIRLINE }}
      />
      {leading}
      <View className="min-w-0 flex-1 gap-0.5">
        {typeof label === "string" ? (
          <Text
            className={cn("font-sans text-[17px] leading-[22px]", TONE[tone])}
            numberOfLines={1}
          >
            {label}
          </Text>
        ) : (
          label
        )}
        {detail ? (
          <Text className="text-muted-foreground font-sans text-[14px] leading-[19px]">
            {detail}
          </Text>
        ) : null}
      </View>
      {typeof value === "string" ? (
        <Text className="text-muted-foreground font-sans text-[17px]">
          {value}
        </Text>
      ) : (
        value
      )}
      {accessory}
      {chevron ? (
        <Icon
          colorClassName="accent-muted-foreground"
          icon={ChevronRight}
          size={18}
          strokeWidth={2}
        />
      ) : null}
    </View>
  );
  if (!onPress) {
    return body;
  }
  return (
    <Pressable
      accessibilityRole="button"
      className="active:bg-foreground/5"
      onPress={onPress}
    >
      {body}
    </Pressable>
  );
}
