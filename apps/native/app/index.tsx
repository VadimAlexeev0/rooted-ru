import { useQuery } from "@tanstack/react-query";
import { Button, Card, Chip } from "heroui-native";
import { Text, View } from "react-native";

import { Container } from "@/components/container";
import { SignIn } from "@/components/sign-in";
import { SignUp } from "@/components/sign-up";
import { authClient } from "@/lib/auth-client";
import { orpc, queryClient } from "@/utils/orpc";

function getApiStatus(isLoading: boolean, isConnected: boolean): string {
  if (isLoading) {
    return "Checking connection…";
  }
  return isConnected ? "Connected to API" : "API unreachable";
}

async function signOut() {
  await authClient.signOut();
  await queryClient.invalidateQueries();
}

async function continueAnonymously() {
  await authClient.signIn.anonymous();
  await queryClient.invalidateQueries();
}

// Scaffold screen only: proves the API and auth work end to end. The real
// home and onboarding screens come from the product and design spec.
export default function Home() {
  const healthCheck = useQuery(orpc.healthCheck.queryOptions());
  const { data: session, isPending } = authClient.useSession();
  const isConnected = healthCheck.data === "OK";

  return (
    <Container className="gap-6 p-6">
      <Card variant="secondary" className="p-4">
        <View className="flex-row items-center justify-between">
          <Card.Title>API</Card.Title>
          <Chip
            variant="secondary"
            color={isConnected ? "success" : "danger"}
            size="sm"
          >
            <Chip.Label>{isConnected ? "Live" : "Offline"}</Chip.Label>
          </Chip>
        </View>
        <Card.Description>
          {getApiStatus(healthCheck.isLoading, isConnected)}
        </Card.Description>
      </Card>

      {session?.user ? (
        <Card variant="secondary" className="gap-3 p-4">
          <Text className="text-foreground text-base">
            {session.user.isAnonymous
              ? "Studying without an account"
              : `Signed in as ${session.user.email}`}
          </Text>
          <Button variant="danger" onPress={signOut} className="self-start">
            <Button.Label>Sign out</Button.Label>
          </Button>
        </Card>
      ) : null}

      {!isPending && !session?.user ? (
        <View className="gap-6">
          <Button variant="secondary" onPress={continueAnonymously}>
            <Button.Label>Continue without an account</Button.Label>
          </Button>
          <SignIn />
          <SignUp />
        </View>
      ) : null}

      {session?.user.isAnonymous ? <SignUp /> : null}
    </Container>
  );
}
