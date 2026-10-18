import { describeDevice } from "@rooted-ru/client/account/devices";
import { displayName } from "@rooted-ru/client/account/name";
import {
  TUNING_FOOTER,
  TUNING_LABEL,
  tuningDetail,
} from "@rooted-ru/client/account/tuning";
import {
  isPremiumRequired,
  premiumLocked,
} from "@rooted-ru/client/billing/gate";
import { premiumRow } from "@rooted-ru/client/billing/plans";
import { roughRank } from "@rooted-ru/client/progress/charts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import { router } from "expo-router";
import * as Sharing from "expo-sharing";
import { Skeleton, Switch, useToast } from "heroui-native";
import { Sparkles, User } from "lucide-react-native";
import { useState } from "react";
import { Linking, Text, View } from "react-native";

import { PalettePicker } from "@/components/palette-picker";
import { Icon } from "@/components/ui/icon";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Screen } from "@/components/ui/screen";
import { currentAppearance, setPalette as savePalette } from "@/lib/appearance";
import type { Palette } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import {
  currentReminder,
  formatTime,
  remindersSupported,
} from "@/lib/reminders";
import {
  currentLabel,
  REMINDER_KEY,
  SESSIONS_KEY,
} from "@/lib/settings-options";
import type { StudyOptionKey } from "@/lib/settings-options";
import { ENV } from "@/src/env";
import { client, orpc } from "@/utils/orpc";

const MODE_LABELS = { dark: "Dark", light: "Light", system: "System" };

const open = (option: string) =>
  router.push({ params: { option }, pathname: "/settings/[option]" });

function Avatar({ name }: { name?: string | null }) {
  const initial = name?.trim().charAt(0).toUpperCase();
  return (
    <View className="bg-primary my-1 size-[42px] items-center justify-center rounded-full">
      {initial ? (
        <Text className="text-primary-foreground font-sans-semibold text-[17px]">
          {initial}
        </Text>
      ) : (
        <Icon
          colorClassName="accent-primary-foreground"
          icon={User}
          size={20}
        />
      )}
    </View>
  );
}

/** Resends the confirmation email to an unconfirmed address. */
function ConfirmEmail({ email }: { email: string }) {
  const { toast } = useToast();
  const [sent, setSent] = useState(false);
  return (
    <ListRow
      label={sent ? "Confirmation email sent" : "Confirm your email"}
      onPress={
        sent
          ? undefined
          : async () => {
              const { error } = await authClient.sendVerificationEmail({
                callbackURL: `${ENV.EXPO_PUBLIC_SITE_URL}/today`,
                email,
              });
              if (error) {
                toast.show({
                  label: error.message || "Couldn’t send the email",
                  variant: "danger",
                });
                return;
              }
              setSent(true);
              toast.show({ label: `Sent to ${email}`, variant: "success" });
            }
      }
      tone={sent ? undefined : "primary"}
    />
  );
}

/** Who's signed in. */
function Profile() {
  const { data: session } = authClient.useSession();
  if (!session) {
    return <Skeleton className="h-[68px] w-full rounded-[16px]" />;
  }
  const { user } = session;
  const name = displayName(user);
  return (
    <ListGroup
      footer={
        user.emailVerified
          ? undefined
          : "Confirming your email lets you reset your password if you forget it."
      }
    >
      <ListRow
        detail={user.email}
        label={
          <Text className="text-foreground font-sans-semibold text-[17px]">
            {name ?? "Your account"}
          </Text>
        }
        leading={<Avatar name={name} />}
      />
      {user.emailVerified ? null : <ConfirmEmail email={user.email} />}
    </ListGroup>
  );
}

function Appearance() {
  const [palette, setPalette] = useState<Palette>(
    () => currentAppearance().palette
  );
  const mode = currentAppearance().appearance;
  return (
    <ListGroup header="Appearance">
      <ListRow
        label="Palette"
        value={
          <PalettePicker
            onChange={async (next) => {
              setPalette(next);
              await savePalette(next);
            }}
            value={palette}
          />
        }
      />
      <ListRow
        chevron
        label="Mode"
        onPress={() => open("mode")}
        value={MODE_LABELS[mode]}
      />
    </ListGroup>
  );
}

function Study() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: profile } = useQuery(orpc.profile.get.queryOptions());
  const reminder = useQuery({
    enabled: remindersSupported,
    queryFn: currentReminder,
    queryKey: REMINDER_KEY,
  });
  const reset = useMutation(
    orpc.profile.resetLevel.mutationOptions({
      onError: (error) =>
        toast.show({ label: error.message, variant: "danger" }),
      onSuccess: async (next) => {
        queryClient.setQueryData(orpc.profile.get.queryKey(), next);
        await queryClient.invalidateQueries({ queryKey: orpc.study.key() });
        toast.show({ label: "Level estimate reset", variant: "success" });
      },
    })
  );
  if (!profile) {
    return <Skeleton className="h-[200px] w-full rounded-[16px]" />;
  }
  const row = (key: StudyOptionKey, label: string) => (
    <ListRow
      chevron
      label={label}
      onPress={() => open(key)}
      value={currentLabel(key, profile)}
    />
  );
  const footer = profile.level ? (
    <Text className="text-muted-foreground px-4 font-sans text-[13px] leading-[18px]">
      You know roughly the top {roughRank(profile.level.frontier)} words.{" "}
      <Text
        accessibilityRole="button"
        className="text-primary font-sans-medium"
        disabled={reset.isPending}
        onPress={() => reset.mutate({})}
      >
        Reset estimate
      </Text>
    </Text>
  ) : (
    "Your level shows up after a round or two of new words."
  );
  return (
    <ListGroup footer={footer} header="Study">
      {row("round-length", "Round length")}
      {row("daily-goal", "Daily goal")}
      {row("target-recall", "Target recall")}
      {remindersSupported ? (
        <ListRow
          chevron
          label="Daily reminder"
          onPress={() => open("reminder")}
          value={reminder.data ? formatTime(reminder.data) : "Off"}
        />
      ) : null}
    </ListGroup>
  );
}

const toPaywall = () =>
  router.push({ params: { from: "cards" }, pathname: "/premium" });

/** The schedule tuned to the learner's own memory, and its switch. */
function Schedule() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: profile } = useQuery(orpc.profile.get.queryOptions());
  const update = useMutation(
    orpc.profile.update.mutationOptions({
      onError: (error) =>
        toast.show({ label: error.message, variant: "danger" }),
      onSuccess: async (next) => {
        queryClient.setQueryData(orpc.profile.get.queryKey(), next);
        await queryClient.invalidateQueries({ queryKey: orpc.study.key() });
      },
    })
  );
  if (!profile) {
    return null;
  }
  const on = update.isPending
    ? (update.variables.fsrsTuned ?? profile.tuning.on)
    : profile.tuning.on;
  const set = (fsrsTuned: boolean) => update.mutate({ fsrsTuned });
  return (
    <ListGroup footer={TUNING_FOOTER} header="Schedule">
      <ListRow
        detail={tuningDetail(profile.tuning)}
        label={TUNING_LABEL}
        onPress={() => set(!on)}
        value={
          <Switch
            accessibilityLabel={TUNING_LABEL}
            isSelected={on}
            onSelectedChange={set}
          />
        }
      />
    </ListGroup>
  );
}

/** Optional card types and audio, switched in place (spec §4.2, §4.6). */
function Cards() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: profile } = useQuery(orpc.profile.get.queryOptions());
  const { data: billing } = useQuery(orpc.billing.status.queryOptions());
  // Type and Listen cards are Premium extras: locked, a toggle opens the
  // paywall, and the server leaves them out of rounds either way.
  const locked = premiumLocked(billing);
  const update = useMutation(
    orpc.profile.update.mutationOptions({
      onError: (error) =>
        isPremiumRequired(error)
          ? toPaywall()
          : toast.show({ label: error.message, variant: "danger" }),
      onSuccess: async (next) => {
        queryClient.setQueryData(orpc.profile.get.queryKey(), next);
        await queryClient.invalidateQueries({ queryKey: orpc.study.key() });
      },
    })
  );
  if (!profile) {
    return null;
  }
  // Show the flipped value straight away, before the server confirms it.
  const shown = update.isPending
    ? { ...profile, ...update.variables }
    : profile;
  const toggle = (
    key: "autoplay" | "typeAnswers" | "listenCards",
    label: string,
    detail?: string
  ) => {
    const gated = locked && key !== "autoplay";
    const set = (on: boolean) =>
      gated ? toPaywall() : update.mutate({ [key]: on });
    return (
      <ListRow
        detail={gated && detail ? `Premium · ${detail}` : detail}
        label={label}
        onPress={() => set(!shown[key])}
        value={
          <Switch
            accessibilityLabel={label}
            isSelected={shown[key] && !gated}
            onSelectedChange={set}
          />
        }
      />
    );
  };
  return (
    <ListGroup
      footer="Type and Listen cards mix into reviews of words you know well. Typing takes Latin letters too."
      header="Cards"
    >
      {toggle("autoplay", "Play audio automatically")}
      {toggle(
        "typeAnswers",
        "Type answers",
        "See the meaning, type the Russian"
      )}
      {toggle("listenCards", "Listen cards", "Hear the word, pick its meaning")}
    </ListGroup>
  );
}

function More() {
  const { data: session } = authClient.useSession();
  const signedIn = Boolean(session);
  const sessions = useQuery({
    enabled: Boolean(signedIn),
    queryFn: async () => {
      const { data } = await authClient.listSessions();
      return data ?? [];
    },
    queryKey: SESSIONS_KEY,
  });
  return (
    <ListGroup>
      <ListRow
        chevron
        label="The alphabet"
        onPress={() => router.push("/alphabet")}
      />
      {signedIn ? (
        <ListRow
          chevron
          label="Devices"
          onPress={() => router.push("/settings/devices")}
          value={
            sessions.data
              ? String(
                  new Set(sessions.data.map((s) => describeDevice(s.userAgent)))
                    .size
                )
              : undefined
          }
        />
      ) : null}
      <ListRow
        chevron
        label="Sources and licences"
        onPress={() => Linking.openURL(`${ENV.EXPO_PUBLIC_SITE_URL}/sources`)}
      />
      <ListRow
        chevron
        label="Privacy"
        onPress={() => Linking.openURL(`${ENV.EXPO_PUBLIC_SITE_URL}/privacy`)}
      />
      <ListRow
        chevron
        label="Terms"
        onPress={() => Linking.openURL(`${ENV.EXPO_PUBLIC_SITE_URL}/terms`)}
      />
    </ListGroup>
  );
}

/**
 * "Download my data": writes the export to a JSON file in the cache and opens
 * the share sheet, so it can be saved to Files or sent anywhere.
 */
async function shareMyData() {
  const data = await client.profile.exportData();
  const file = new File(
    Paths.cache,
    `rooted-russian-data-${new Date().toISOString().slice(0, 10)}.json`
  );
  if (file.exists) {
    file.delete();
  }
  file.create();
  file.write(JSON.stringify(data, null, 2));
  await Sharing.shareAsync(file.uri, {
    UTI: "public.json",
    dialogTitle: "Your Rooted Russian data",
    mimeType: "application/json",
  });
}

function AccountActions() {
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  if (!session) {
    return null;
  }
  return (
    <ListGroup>
      <ListRow
        label="Sign out"
        onPress={async () => {
          await authClient.signOut();
          queryClient.clear();
        }}
        tone="primary"
      />
      <ListRow
        label={exporting ? "Preparing your data…" : "Download my data"}
        onPress={
          exporting
            ? undefined
            : async () => {
                setExporting(true);
                try {
                  await shareMyData();
                } catch {
                  toast.show({
                    label: "Couldn’t prepare your data. Try again in a moment.",
                    variant: "danger",
                  });
                }
                setExporting(false);
              }
        }
        tone="primary"
      />
      <ListRow
        label="Delete account"
        onPress={() => router.push("/settings/delete-account")}
        tone="danger"
      />
    </ListGroup>
  );
}

/** Settings (spec §7.8, deck redesign): grouped rows, one page per choice. */
export default function Settings() {
  const { data: premium } = useQuery(orpc.billing.status.queryOptions());
  return (
    <Screen back className="gap-[26px]" title="Settings">
      <Profile />
      <ListGroup>
        {/* With Premium the row only says where it's billed: the app never
            links to web billing (store rules), and app-store Premium is
            managed in the phone's settings. */}
        <ListRow
          chevron={!premium?.premium}
          detail={premiumRow(premium).detail}
          label="Rooted Premium"
          leading={
            <View className="bg-primary size-[30px] items-center justify-center rounded-[8px]">
              <Icon
                colorClassName="accent-primary-foreground"
                icon={Sparkles}
                size={17}
              />
            </View>
          }
          onPress={
            premium?.premium
              ? undefined
              : () =>
                  router.push({
                    params: { from: "settings" },
                    pathname: "/premium",
                  })
          }
          value={premiumRow(premium).value}
        />
      </ListGroup>
      <Appearance />
      <Study />
      <Schedule />
      <Cards />
      <More />
      <AccountActions />
    </Screen>
  );
}
