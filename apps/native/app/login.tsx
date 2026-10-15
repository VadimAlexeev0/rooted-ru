import { Link, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";

import { SignIn } from "@/components/sign-in";
import { SignUp } from "@/components/sign-up";
import { Stressed } from "@/components/stressed";
import { Screen } from "@/components/ui/screen";
import { authClient } from "@/lib/auth-client";

/** Sign in, or save a guest's progress to a new account. */
export default function Login() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const { data: session } = authClient.useSession();
  const signUp = mode === "signup";
  const guest = session?.user.isAnonymous === true;

  let lede = "Welcome back. Your words are where you left them.";
  if (signUp) {
    lede = guest
      ? "Keep everything you’ve studied so far, on every device."
      : "One account for your words on every device.";
  }

  return (
    <Screen back className="gap-6 pt-2">
      <View className="gap-1.5">
        <Stressed
          className="font-headword text-stress text-xl leading-[30px]"
          text="ко́рень"
        />
        <Text
          accessibilityRole="header"
          className="font-headword-semibold text-foreground text-[36px] leading-[50px] tracking-[-0.5px]"
        >
          {signUp ? "Save your progress" : "Sign in"}
        </Text>
        <Text className="text-muted-foreground font-sans text-[17px] leading-[24px]">
          {lede}
        </Text>
      </View>
      {signUp ? <SignUp /> : <SignIn />}
      <Link
        className="text-primary font-sans-medium py-2 text-center text-[15px]"
        href={{
          params: { mode: signUp ? "signin" : "signup" },
          pathname: "/login",
        }}
        replace
      >
        {signUp ? "I already have an account" : "Create an account"}
      </Link>
    </Screen>
  );
}
