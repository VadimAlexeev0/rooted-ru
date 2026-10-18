import { describeDevice } from "@rooted-ru/client/account/devices";
import { displayName } from "@rooted-ru/client/account/name";
import {
  EMAIL_REMINDER_FOOTER,
  EMAIL_REMINDER_LABEL,
  emailReminderDetail,
  formatHour,
} from "@rooted-ru/client/account/reminders";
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
import { clearPack, refreshPack } from "@rooted-ru/client/offline/store";
import { useOfflineData } from "@rooted-ru/client/offline/use-offline";
import { useOnline } from "@rooted-ru/client/online";
import { roughRank } from "@rooted-ru/client/progress/charts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import { router } from "expo-router";
import * as Sharing from "expo-sharing";
import { Dialog, Skeleton, Switch, useToast } from "heroui-native";
import { Sparkles, User } from "lucide-react-native";
import { useState } from "react";
import { Linking, Text, View } from "react-native";

import { PalettePicker } from "@/components/palette-picker";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Screen } from "@/components/ui/screen";
import {
  analyticsAvailable,
  analyticsOff,
  setAnalyticsOn,
} from "@/lib/analytics";
import { setPalette as savePalette, useAppearance } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { offlineStore } from "@/lib/offline";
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
  const { appearance: mode, palette } = useAppearance();
  return (
    <ListGroup header="Appearance">
      <ListRow
        label="Palette"
        value={
          <PalettePicker
            onChange={async (next) => {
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

/** The opt-in daily email, and the hour it goes out (plan step 9). */
function EmailReminders() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: profile } = useQuery(orpc.profile.get.queryOptions());
  const { data: session } = authClient.useSession();
  const update = useMutation(
    orpc.profile.update.mutationOptions({
      onError: (error) =>
        toast.show({ label: error.message, variant: "danger" }),
      onSuccess: (next) => {
        queryClient.setQueryData(orpc.profile.get.queryKey(), next);
      },
    })
  );
  if (!profile) {
    return null;
  }
  const reminders = {
    ...profile.reminders,
    email: update.isPending
      ? (update.variables.emailReminders ?? profile.reminders.email)
      : profile.reminders.email,
  };
  const set = (emailReminders: boolean) => update.mutate({ emailReminders });
  return (
    <ListGroup footer={EMAIL_REMINDER_FOOTER} header="Email">
      <ListRow
        detail={emailReminderDetail(
          reminders,
          session?.user.emailVerified ?? true
        )}
        label={EMAIL_REMINDER_LABEL}
        onPress={() => set(!reminders.email)}
        value={
          <Switch
            accessibilityLabel={EMAIL_REMINDER_LABEL}
            isSelected={reminders.email}
            onSelectedChange={set}
          />
        }
      />
      {reminders.email ? (
        <ListRow
          chevron
          label="Email time"
          onPress={() => open("email-hour")}
          value={formatHour(reminders.hour)}
        />
      ) : null}
    </ListGroup>
  );
}

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long" });
const OFFLINE_LABEL = "Study offline";

/** Keeps a week of rounds on the phone, for studying without a connection. */
function OfflineStudy() {
  const data = useOfflineData(offlineStore);
  const online = useOnline();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const pack = data?.pack ?? null;
  const set = async (on: boolean) => {
    if (!on) {
      await clearPack(offlineStore);
      return;
    }
    setBusy(true);
    try {
      await refreshPack(client, offlineStore);
    } catch {
      toast.show({
        description: "Check your connection and try again.",
        label: "Couldn’t download your words",
        variant: "danger",
      });
    }
    setBusy(false);
  };
  let detail = "Keeps a week of words on this phone";
  if (busy) {
    detail = "Downloading…";
  } else if (pack) {
    detail = `${pack.words.length} words, ready until ${WEEKDAY.format(pack.until)}`;
  }
  const disabled = busy || !(pack || online);
  return (
    <ListGroup footer="Study rounds without a connection. They count toward your streak and schedule once you’re back online, and the words refresh by themselves.">
      <ListRow
        detail={detail}
        label={OFFLINE_LABEL}
        onPress={disabled ? undefined : () => set(!pack)}
        value={
          <Switch
            accessibilityLabel={OFFLINE_LABEL}
            isDisabled={disabled}
            isSelected={pack !== null || busy}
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

const ANALYTICS_LABEL = "Share usage data";

/** Analytics on this device: on by default, off in one switch. */
function Privacy() {
  const queryClient = useQueryClient();
  const key = ["analytics-off"];
  const { data: off } = useQuery({
    enabled: analyticsAvailable,
    queryFn: analyticsOff,
    queryKey: key,
  });
  if (!analyticsAvailable || off === undefined) {
    return null;
  }
  const set = async (on: boolean) => {
    queryClient.setQueryData(key, !on);
    await setAnalyticsOn(on);
  };
  return (
    <ListGroup footer="Counts which screens get used and catches crashes, so we can fix them. No recordings, and what you type is never included.">
      <ListRow
        label={ANALYTICS_LABEL}
        onPress={() => set(off)}
        value={
          <Switch
            accessibilityLabel={ANALYTICS_LABEL}
            isSelected={!off}
            onSelectedChange={set}
          />
        }
      />
    </ListGroup>
  );
}

function SignOutDialog({
  isOpen,
  onOpenChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay />
        <Dialog.Content className="gap-2 rounded-[24px] p-6">
          <Dialog.Title className="font-sans-semibold text-xl">
            Sign out?
          </Dialog.Title>
          <Dialog.Description className="font-sans text-[15px]">
            Your words and progress stay with your account. Sign in again to
            pick up where you left off.
          </Dialog.Description>
          <View className="mt-4 gap-2">
            <BigButton
              label="Stay signed in"
              onPress={() => onOpenChange(false)}
            />
            <BigButton
              label="Sign out"
              onPress={async () => {
                onOpenChange(false);
                await authClient.signOut();
                queryClient.clear();
              }}
              variant="secondary"
            />
          </View>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}

function AccountActions() {
  const { data: session } = authClient.useSession();
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  if (!session) {
    return null;
  }
  return (
    <>
      <ListGroup>
        <ListRow
          label="Sign out"
          onPress={() => setLeaving(true)}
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
                      label:
                        "Couldn’t prepare your data. Try again in a moment.",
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
      <SignOutDialog isOpen={leaving} onOpenChange={setLeaving} />
    </>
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
      <EmailReminders />
      <OfflineStudy />
      <Cards />
      <More />
      <Privacy />
      <AccountActions />
    </Screen>
  );
}
