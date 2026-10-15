import { Link } from "expo-router";
import { useToast } from "heroui-native";
import { ArrowRight } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";

import { Container } from "@/components/container";
import { BigButton } from "@/components/ui/big-button";
import { RootFamily } from "@/components/welcome/root-family";
import { authClient } from "@/lib/auth-client";
import { queryClient } from "@/utils/orpc";

/**
 * Welcome (product spec §7.1): studying within a minute, no account needed.
 * Signing in anonymously swaps this screen for Today (see the root layout).
 */
export default function Welcome() {
  const [starting, setStarting] = useState(false);
  const { toast } = useToast();

  const start = async () => {
    setStarting(true);
    const result = await authClient.signIn.anonymous();
    if (result.error) {
      setStarting(false);
      toast.show({
        label: result.error.message ?? "Couldn’t start. Try again.",
        variant: "danger",
      });
      return;
    }
    await queryClient.invalidateQueries();
  };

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
          isLoading={starting}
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
