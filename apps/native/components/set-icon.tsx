import type { LucideIcon } from "lucide-react-native";
import {
  BookOpen,
  Briefcase,
  Clock,
  Heart,
  House,
  Languages,
  Leaf,
  Music,
  Palette,
  PersonStanding,
  Shirt,
  TrainFront,
  Users,
  UtensilsCrossed,
} from "lucide-react-native";
import { View } from "react-native";
import { useCSSVariable } from "uniwind";

/** An icon per Explore set (seed/scripts/build_content.py); a book otherwise. */
const ICONS: Record<string, LucideIcon> = {
  body: PersonStanding,
  clothing: Shirt,
  colours: Palette,
  family: Users,
  feelings: Heart,
  "food-and-drink": UtensilsCrossed,
  "getting-around": TrainFront,
  home: House,
  jobs: Briefcase,
  languages: Languages,
  music: Music,
  nature: Leaf,
  time: Clock,
};

export function SetIcon({ slug }: { slug: string }) {
  const primary = useCSSVariable("--accent");
  const Icon = ICONS[slug] ?? BookOpen;
  return (
    <View className="bg-primary/12 size-10 items-center justify-center rounded-full">
      <Icon color={String(primary)} size={20} strokeWidth={1.75} />
    </View>
  );
}
