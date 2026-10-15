import { PressableFeedback } from "heroui-native";
import type { LucideIcon } from "lucide-react-native";
import type { ComponentProps } from "react";
import { useCSSVariable } from "uniwind";

/** A round, bordered icon button for screen headers. */
export function IconButton({
  icon: Icon,
  label,
  ...props
}: {
  icon: LucideIcon;
  label: string;
} & Omit<ComponentProps<typeof PressableFeedback>, "children">) {
  const foreground = useCSSVariable("--foreground");
  return (
    <PressableFeedback
      accessibilityLabel={label}
      accessibilityRole="button"
      className="bg-card border-border size-10 items-center justify-center rounded-full border"
      hitSlop={6}
      {...props}
    >
      <Icon color={String(foreground)} size={18} strokeWidth={1.75} />
    </PressableFeedback>
  );
}
