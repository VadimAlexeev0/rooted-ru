import { Link, router } from "expo-router";
import { ArrowRight } from "lucide-react-native";
import { Text, View } from "react-native";

import { Container } from "@/components/container";
import { BigButton } from "@/components/ui/big-button";
import { RootFamily } from "@/components/welcome/root-family";

/**
 * Welcome (product spec §7.1): studying within a minute, no account needed.
 * Onboarding creates the (anonymous) learner at its end, not here.
 */
const start = () => {
  router.push("/onboarding");
};

export default function Welcome() {
  return (
    <Container safeTop>
      <View className="gap-5 px-5 pb-8">
        <Text className="font-sans-semibold text-foreground text-sm tracking-wide lowercase">
          rooted russian
        </Text>
        <Text
          accessibilityRole="header"
          className="font-headword text-foreground text-[44px] leading-[66px] tracking-[-1px]"
        >
          A few minutes a day, and the words stay.
        </Text>
        <Text className="text-muted-foreground font-sans text-[17px] leading-[26px]">
          Each word comes back just before you’d forget it, next to the words it
          grows from.
        </Text>
        <BigButton
          className="mt-2"
          label="Start learning"
          onPress={start}
          trailingIcon={ArrowRight}
        />
        <View className="flex-row items-center justify-between">
          <Text className="text-muted-foreground font-sans text-sm">
            No account needed.
          </Text>
          <Link className="text-primary font-sans-medium text-sm" href="/login">
            I have an account
          </Link>
        </View>
      </View>
      <RootFamily />
    </Container>
  );
}
