import { cn, PressableFeedback } from "heroui-native";
import type { LucideIcon } from "lucide-react-native";
import type { ComponentProps } from "react";
import { Text } from "react-native";
import { useCSSVariable } from "uniwind";

type Variant = "primary" | "secondary" | "outline" | "forgot" | "light";

const ROOT: Record<Variant, string> = {
  forgot: "bg-forgot/12",
  light: "bg-card",
  outline: "bg-card border-border border",
  primary: "bg-primary",
  secondary: "bg-default",
};

const LABEL: Record<Variant, string> = {
  forgot: "text-forgot",
  light: "text-primary",
  outline: "text-foreground",
  primary: "text-primary-foreground",
  secondary: "text-foreground",
};

const ICON: Record<Variant, string> = {
  forgot: "--danger",
  light: "--accent",
  outline: "--foreground",
  primary: "--accent-foreground",
  secondary: "--foreground",
};

/** The 56 pt answer and call-to-action button (design system §6). */
export function BigButton({
  className,
  icon: Icon,
  isDisabled,
  label,
  trailingIcon: TrailingIcon,
  variant = "primary",
  ...props
}: {
  label: string;
  variant?: Variant;
  icon?: LucideIcon;
  trailingIcon?: LucideIcon;
  isDisabled?: boolean;
  className?: string;
} & Omit<ComponentProps<typeof PressableFeedback>, "children" | "className">) {
  const color = String(useCSSVariable(ICON[variant]));
  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      className={cn(
        "h-14 flex-row items-center justify-center gap-2 rounded-[14px] px-5",
        ROOT[variant],
        isDisabled && "opacity-50",
        className
      )}
      isDisabled={isDisabled}
      {...props}
    >
      {Icon ? <Icon color={color} size={20} strokeWidth={2} /> : null}
      <Text className={cn("font-sans-semibold text-[17px]", LABEL[variant])}>
        {label}
      </Text>
      {TrailingIcon ? (
        <TrailingIcon color={color} size={20} strokeWidth={2} />
      ) : null}
    </PressableFeedback>
  );
}
