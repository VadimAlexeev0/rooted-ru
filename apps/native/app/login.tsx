import { Link, Redirect, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";

import { ForgotPassword } from "@/components/forgot-password";
import { SignIn } from "@/components/sign-in";
import { SignUp } from "@/components/sign-up";
import { Stressed } from "@/components/stressed";
import { Screen } from "@/components/ui/screen";
import { authClient } from "@/lib/auth-client";

/** Sign in, or create an account. */
export default function Login() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const { data: session, isPending } = authClient.useSession();
  // Signing in (or up) lands on Today once the session has caught up; going
  // there sooner hits Today's guard while it still reads signed out.
  if (session && !isPending) {
    return <Redirect href="/today" />;
  }
  const signUp = mode === "signup";
  const forgot = mode === "forgot";

  let lede = "Welcome back. Your words are where you left them.";
  let title = "Sign in";
  let switchLabel = "Create an account";
  if (forgot) {
    lede = "Enter the email you signed up with and we’ll send you a link.";
    title = "Reset your password";
    switchLabel = "Back to sign in";
  } else if (signUp) {
    title = "Create your account";
    switchLabel = "I already have an account";
    lede = "One account for your words on every device and on the web.";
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
          {title}
        </Text>
        <Text className="text-muted-foreground font-sans text-[17px] leading-[24px]">
          {lede}
        </Text>
      </View>
      {forgot ? <ForgotPassword /> : null}
      {signUp ? <SignUp /> : null}
      {signUp || forgot ? null : <SignIn />}
      {signUp || forgot ? null : (
        <Link
          className="text-primary font-sans-medium py-2 text-center text-[15px]"
          href={{ params: { mode: "forgot" }, pathname: "/login" }}
          replace
        >
          Forgot password?
        </Link>
      )}
      <Link
        className="text-primary font-sans-medium py-2 text-center text-[15px]"
        href={{
          params: { mode: signUp || forgot ? "signin" : "signup" },
          pathname: "/login",
        }}
        replace
      >
        {switchLabel}
      </Link>
    </Screen>
  );
}
