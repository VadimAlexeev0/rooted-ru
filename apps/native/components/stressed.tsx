import { splitStress, stressLabel } from "@rooted-ru/content";
import { cn } from "heroui-native";
import { Text } from "react-native";
import type { TextProps } from "react-native";

/**
 * Russian text with its stressed vowels marked twice over: the acute accent
 * and the stress colour (design system §4). ё carries no extra mark.
 * Screen readers hear the word plus where its stress falls.
 */
export function Stressed({
  className,
  text,
  ...props
}: {
  className?: string;
  text: string;
} & Pick<
  TextProps,
  "accessibilityRole" | "adjustsFontSizeToFit" | "numberOfLines" | "style"
>) {
  return (
    <Text
      {...props}
      accessibilityLabel={stressLabel(text)}
      className={cn("text-foreground", className)}
    >
      {splitStress(text).map((segment, index) =>
        segment.stressed ? (
          <Text className="text-stress" key={index}>
            {segment.text}
            {/ё/iu.test(segment.text) ? "" : "́"}
          </Text>
        ) : (
          segment.text
        )
      )}
    </Text>
  );
}
