import { Link, router } from "expo-router";
import { cn } from "heroui-native";
import { ArrowRight } from "lucide-react-native";
import { Text, useWindowDimensions, View } from "react-native";

import { Container } from "@/components/container";
import { BigButton } from "@/components/ui/big-button";
import { RootWord } from "@/components/welcome/root-word";

/**
 * Welcome (product spec §7.1): a few questions, an account, then the first
 * round. Onboarding creates the account near its end, not here. One screen,
 * never scrolled: the root figure takes whatever height the pitch leaves.
 */
const start = () => {
  router.push("/onboarding");
};

export default function Welcome() {
  const { height } = useWindowDimensions();
  return (
    <Container isScrollable={false} safeTop>
      <View className="flex-1 px-5 pb-3">
        <Text className="font-sans-semibold text-foreground text-sm tracking-wide lowercase">
          rooted russian
        </Text>
        <RootWord />
        <View className="gap-3">
          <Text
            accessibilityRole="header"
            className={cn(
              "font-headword text-foreground tracking-[-0.5px]",
              height < 700
                ? "text-[28px] leading-[35px]"
                : "text-[32px] leading-[40px]"
            )}
          >
            A few minutes a day, and the words stay.
          </Text>
          <Text className="text-muted-foreground font-sans text-base leading-[23px]">
            Each word comes back just before you’d forget it, next to the words
            it grows from.
          </Text>
          <BigButton
            className="mt-3"
            label="Start learning"
            onPress={start}
            trailingIcon={ArrowRight}
          />
          <View className="flex-row items-center justify-between">
            <Text className="text-muted-foreground font-sans text-sm">
              Free to start.
            </Text>
            <Link
              className="text-primary font-sans-medium py-3 text-sm"
              href="/login"
            >
              I have an account
            </Link>
          </View>
        </View>
      </View>
    </Container>
  );
}
