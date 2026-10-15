import { Link, Stack } from "expo-router";
import { Text, View } from "react-native";

import { Container } from "@/components/container";

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: "" }} />
      <Container>
        <View className="flex-1 items-center justify-center gap-3 px-6">
          <Text
            accessibilityRole="header"
            className="font-headword text-foreground text-center text-[32px] leading-[38px]"
          >
            This screen didn’t take root.
          </Text>
          <Text className="text-muted-foreground text-center font-sans">
            The link may be old, or the address has a typo.
          </Text>
          <View className="bg-primary/40 my-4 h-16 w-px" />
          <Link className="text-primary font-sans-medium" dismissTo href="/">
            Back to the start
          </Link>
        </View>
      </Container>
    </>
  );
}
