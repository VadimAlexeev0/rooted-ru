import type { LucideIcon, LucideProps } from "lucide-react-native";
import { withUniwind } from "uniwind";

function Glyph({ icon: Shape, ...props }: LucideProps & { icon: LucideIcon }) {
  return <Shape {...props} />;
}

/**
 * A Lucide icon coloured by class, so it follows the palette and mode:
 * `<Icon icon={Check} colorClassName="accent-primary" />`. Defaults to the
 * design system's 1.75 stroke.
 */
const Styled = withUniwind(Glyph);

export function Icon({
  colorClassName = "accent-foreground",
  size = 20,
  strokeWidth = 1.75,
  ...props
}: Omit<LucideProps, "color"> & {
  icon: LucideIcon;
  colorClassName?: string;
}) {
  return (
    <Styled
      colorClassName={colorClassName}
      size={size}
      strokeWidth={strokeWidth}
      {...props}
    />
  );
}
