import { roughRank } from "@rooted-ru/client/progress/charts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, router } from "expo-router";
import {
  Button,
  Input,
  Label,
  Skeleton,
  TextField,
  useToast,
} from "heroui-native";
import { useState } from "react";
import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { Container } from "@/components/container";
import { Devices } from "@/components/devices";
import { PalettePicker } from "@/components/palette-picker";
import { SectionLabel } from "@/components/ui/screen-title";
import { Segmented } from "@/components/ui/segmented";
import {
  currentAppearance,
  setAppearance,
  setPalette as savePalette,
} from "@/lib/appearance";
import type { Appearance, Palette } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { orpc } from "@/utils/orpc";

const APPEARANCE = [
  { label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
] as const;

const LENGTHS = [
  { label: "10", value: "short" },
  { label: "20", value: "standard" },
  { label: "40", value: "long" },
] as const;

const GOALS = [
  { label: "1", value: "1" },
  { label: "2", value: "2" },
  { label: "3", value: "3" },
] as const;

const RECALL = [
  { label: "80%", value: "0.8" },
  { label: "85%", value: "0.85" },
  { label: "90%", value: "0.9" },
  { label: "95%", value: "0.95" },
] as const;

function Section({ children, title }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      <SectionLabel>{title}</SectionLabel>
      <View className="bg-card border-border gap-5 rounded-[16px] border p-4">
        {children}
      </View>
    </View>
  );
}

/** One setting: its name, an optional hint, then the control. */
function Setting({
  children,
  hint,
  label,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-2.5">
      <View className="gap-0.5">
        <Text className="text-foreground font-sans-medium text-[15px]">
          {label}
        </Text>
        {hint ? (
          <Text className="text-muted-foreground font-sans text-[13px]">
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Account() {
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  if (!session) {
    return null;
  }
  if (session.user.isAnonymous) {
    return (
      <Section title="Account">
        <Text className="text-muted-foreground font-sans text-base">
          You’re studying without an account. Save your progress to keep it on
          every device.
        </Text>
        <Link asChild href={{ params: { mode: "signup" }, pathname: "/login" }}>
          <Button className="self-start">
            <Button.Label>Save your progress</Button.Label>
          </Button>
        </Link>
      </Section>
    );
  }
  return (
    <>
      <Section title="Account">
        <Text className="text-foreground font-sans text-base">
          Signed in as {session.user.email}
        </Text>
        <Button
          className="self-start"
          onPress={async () => {
            await authClient.signOut();
            queryClient.clear();
          }}
          variant="outline"
        >
          <Button.Label>Sign out</Button.Label>
        </Button>
      </Section>
      <Section title="Devices">
        <Devices />
      </Section>
    </>
  );
}

/** Typing DELETE confirms; learning data is deleted too (§7.8). */
function DeleteAccount() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const remove = useMutation(
    orpc.profile.deleteAccount.mutationOptions({
      onError: (error) =>
        toast.show({ label: error.message, variant: "danger" }),
      onSuccess: async () => {
        await authClient.signOut().catch(() => null);
        queryClient.clear();
      },
    })
  );
  return (
    <Section title="Delete account">
      <Text className="text-muted-foreground font-sans text-base">
        Deletes your account and everything you’ve learned here: words, reviews
        and streaks. This can’t be undone.
      </Text>
      {open ? (
        <View className="gap-3">
          <TextField>
            <Label>Type DELETE to confirm</Label>
            <Input
              autoCapitalize="characters"
              autoCorrect={false}
              onChangeText={setTyped}
              value={typed}
            />
          </TextField>
          <View className="flex-row gap-3">
            <Button
              className="flex-1"
              onPress={() => {
                setOpen(false);
                setTyped("");
              }}
              variant="outline"
            >
              <Button.Label>Keep it</Button.Label>
            </Button>
            <Button
              className="flex-1"
              isDisabled={typed !== "DELETE" || remove.isPending}
              onPress={() => remove.mutate({ confirm: "DELETE" })}
              variant="danger"
            >
              <Button.Label>Delete</Button.Label>
            </Button>
          </View>
        </View>
      ) : (
        <Button
          className="self-start"
          onPress={() => setOpen(true)}
          variant="danger-soft"
        >
          <Button.Label>Delete account</Button.Label>
        </Button>
      )}
    </Section>
  );
}

export default function Settings() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [choice, setChoice] = useState<Appearance>(
    () => currentAppearance().appearance
  );
  const [palette, setPalette] = useState<Palette>(
    () => currentAppearance().palette
  );
  const { data: profile } = useQuery(orpc.profile.get.queryOptions());
  const onSuccess = (next: NonNullable<typeof profile>) => {
    queryClient.setQueryData(orpc.profile.get.queryKey(), next);
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.progress.key() });
  };
  const onError = (error: Error) =>
    toast.show({ label: error.message, variant: "danger" });
  const update = useMutation(
    orpc.profile.update.mutationOptions({ onError, onSuccess })
  );
  const reset = useMutation(
    orpc.profile.resetLevel.mutationOptions({
      onError,
      onSuccess: (next) => {
        onSuccess(next);
        toast.show({ label: "Level estimate reset", variant: "success" });
      },
    })
  );

  return (
    <Container>
      <View className="gap-6 px-5 pt-2 pb-12">
        <Account />
        <Section title="Appearance">
          <Setting label="Palette">
            <PalettePicker
              onChange={(next) => {
                setPalette(next);
                void savePalette(next);
              }}
              value={palette}
            />
          </Setting>
          <Setting label="Mode">
            <Segmented
              label="Mode"
              onChange={(next) => {
                setChoice(next);
                void setAppearance(next);
              }}
              options={APPEARANCE}
              value={choice}
            />
          </Setting>
        </Section>
        {profile ? (
          <Section title="Study">
            <Setting label="Round length" hint="Words per round">
              <Segmented
                label="Round length"
                onChange={(sessionLength) => update.mutate({ sessionLength })}
                options={LENGTHS}
                value={profile.sessionLength}
              />
            </Setting>
            <Setting label="Daily goal" hint="Rounds a day">
              <Segmented
                label="Daily goal"
                onChange={(goal) => update.mutate({ dailyGoal: Number(goal) })}
                options={GOALS}
                value={String(profile.dailyGoal) as "1" | "2" | "3"}
              />
            </Setting>
            <Setting
              hint="Higher means more reviews and fewer forgotten words."
              label="Target recall"
            >
              <Segmented
                label="Target recall"
                onChange={(value) =>
                  update.mutate({ targetRecall: Number(value) })
                }
                options={RECALL}
                value={
                  String(profile.targetRecall) as
                    | "0.8"
                    | "0.85"
                    | "0.9"
                    | "0.95"
                }
              />
            </Setting>
          </Section>
        ) : (
          <Skeleton className="h-56 w-full rounded-[16px]" />
        )}
        {profile ? (
          <Section title="Level">
            <Text className="text-muted-foreground font-sans text-base">
              {profile.level
                ? `You know roughly the top ${roughRank(profile.level.frontier)} words. Resetting starts the estimate again from your answers.`
                : "Your level shows up after a round or two of new words."}
            </Text>
            {profile.level ? (
              <Button
                className="self-start"
                isDisabled={reset.isPending}
                onPress={() => reset.mutate({})}
                variant="outline"
              >
                <Button.Label>Reset level estimate</Button.Label>
              </Button>
            ) : null}
          </Section>
        ) : null}
        <Section title="Alphabet">
          <Text className="text-muted-foreground font-sans text-base">
            All 33 letters in six short lessons, with a word for each.
          </Text>
          <Button
            className="self-start"
            onPress={() => router.push("/alphabet")}
            variant="outline"
          >
            <Button.Label>Open the alphabet</Button.Label>
          </Button>
        </Section>
        <DeleteAccount />
      </View>
    </Container>
  );
}
