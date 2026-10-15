import { cn, PressableFeedback } from "heroui-native";
import type { LucideIcon } from "lucide-react-native";
import type { ComponentProps } from "react";

import { Icon } from "./icon";

/**
 * A round, filled icon button for screen chrome: back, close, save. 36 pt
 * to look, 44 pt to touch.
 */
export function IconButton({
  className,
  colorClassName = "accent-foreground",
  icon,
  label,
  size = 18,
  ...props
}: {
  icon: LucideIcon;
  label: string;
  size?: number;
  colorClassName?: string;
  className?: string;
} & Omit<ComponentProps<typeof PressableFeedback>, "children" | "className">) {
  return (
    <PressableFeedback
      accessibilityLabel={label}
      accessibilityRole="button"
      className={cn(
        "bg-foreground/7 size-9 items-center justify-center rounded-full",
        className
      )}
      hitSlop={6}
      {...props}
    >
      <Icon
        colorClassName={colorClassName}
        icon={icon}
        size={size}
        strokeWidth={2.25}
      />
    </PressableFeedback>
  );
}
