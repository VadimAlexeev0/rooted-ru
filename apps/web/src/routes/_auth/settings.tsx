import { displayName } from "@rooted-ru/client/account/name";
import {
  EMAIL_REMINDER_FOOTER,
  EMAIL_REMINDER_LABEL,
  emailReminderDetail,
  reminderHours,
} from "@rooted-ru/client/account/reminders";
import { STUDY_OPTIONS } from "@rooted-ru/client/account/study-options";
import type { StudyOptionKey } from "@rooted-ru/client/account/study-options";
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
import {
  OFFLINE_STUDY_LABEL,
  offlineStudyDetail,
  offlineStudyFooter,
} from "@rooted-ru/client/offline/copy";
import {
  clearPack,
  forgetOffline,
  leaveOffline,
  refreshPack,
} from "@rooted-ru/client/offline/store";
import { useOfflineData } from "@rooted-ru/client/offline/use-offline";
import { cannotLoad, useOnline } from "@rooted-ru/client/online";
import { roughRank } from "@rooted-ru/client/progress/charts";
import { Button } from "@rooted-ru/ui/components/button";
import { Input } from "@rooted-ru/ui/components/input";
import { Label } from "@rooted-ru/ui/components/label";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronsUpDown, Sparkles, User } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { Devices } from "@/components/devices";
import { ListGroup, ListRow } from "@/components/list";
import { LoadNotice } from "@/components/load-notice";
import { PageHeader } from "@/components/page-header";
import { PalettePicker } from "@/components/palette-picker";
import { ToggleRow } from "@/components/toggle-row";
import {
  analytics,
  consentSnapshot,
  serverConsentSnapshot,
  setAnalyticsConsent,
  subscribeConsent,
} from "@/lib/analytics";
import { authClient } from "@/lib/auth-client";
import { offlineStore } from "@/lib/offline";
import { currentPalette, setPalette as savePalette } from "@/lib/palette";
import type { Palette } from "@/lib/palette";
import { client, orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/settings")({
  component: SettingsPage,
  head: () => ({ meta: [{ title: "Settings · Rooted Russian" }] }),
});

const MODES = [
  { label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
] as const;

/**
 * A row's value that opens the browser's own picker: the current label
 * and an up-down chevron, with a transparent select over the whole row.
 */
function SelectValue({
  choices,
  label,
  onChange,
  value,
}: {
  label: string;
  value: string;
  choices: readonly { value: string; label: string; detail?: string }[];
  onChange: (value: string) => void;
}) {
  const current = choices.find((choice) => choice.value === value);
  return (
    <>
      <span className="text-muted-foreground text-[17px]">
        {current?.label}
      </span>
      <ChevronsUpDown
        aria-hidden
        className="text-muted-foreground/70 size-4 shrink-0"
      />
      <select
        aria-label={label}
        className="focus-visible:ring-ring/50 absolute inset-0 cursor-pointer appearance-none bg-transparent text-transparent outline-none focus-visible:ring-2 focus-visible:ring-inset"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {choices.map((choice) => (
          <option
            className="bg-card text-foreground"
            key={choice.value}
            value={choice.value}
          >
            {choice.detail
              ? `${choice.label} · ${choice.detail}`
              : choice.label}
          </option>
        ))}
      </select>
    </>
  );
}

function Avatar({ name }: { name?: string | null }) {
  const initial = name?.trim().charAt(0).toUpperCase();
  return (
    <span
      aria-hidden
      className="bg-primary text-primary-foreground my-1 grid size-[42px] shrink-0 place-items-center rounded-full text-[17px] font-semibold"
    >
      {initial || <User className="size-5" />}
    </span>
  );
}

/** Who's signed in. */
function Profile() {
  const { data: session } = authClient.useSession();
  if (!session) {
    return <Skeleton className="h-[68px] w-full rounded-2xl" />;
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
        detail={<span className="block truncate">{user.email}</span>}
        label={
          <span className="truncate text-[17px] font-semibold">
            {name ?? "Your account"}
          </span>
        }
        leading={<Avatar name={name} />}
      />
      {user.emailVerified ? null : <ConfirmEmail email={user.email} />}
    </ListGroup>
  );
}

/** Resends the confirmation email to an unconfirmed address. */
function ConfirmEmail({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  return (
    <ListRow
      label={sent ? "Confirmation email sent" : "Confirm your email"}
      onClick={
        sent
          ? undefined
          : async () => {
              const { error } = await authClient.sendVerificationEmail({
                callbackURL: `${window.location.origin}/settings`,
                email,
              });
              if (error) {
                toast.error(error.message || "Couldn’t send the email");
                return;
              }
              setSent(true);
              toast.success(`Sent to ${email}`);
            }
      }
      tone={sent ? undefined : "primary"}
    />
  );
}

/** The one analytics choice: off unless the learner turns it on. */
function Recordings() {
  const consent = useSyncExternalStore(
    subscribeConsent,
    consentSnapshot,
    serverConsentSnapshot
  );
  if (consent === "off") {
    return null;
  }
  return (
    <ListGroup footer="Off unless you turn it on. Shares how screens get used so we can make the app easier. What you type is never included.">
      <ToggleRow
        checked={consent === "granted"}
        label="Help improve Rooted Russian"
        onChange={(on) => {
          void setAnalyticsConsent(on ? "granted" : "denied");
        }}
      />
    </ListGroup>
  );
}

function Appearance() {
  const { setTheme, theme } = useTheme();
  const [palette, setPalette] = useState<Palette>(currentPalette);
  return (
    <ListGroup header="Appearance">
      <ListRow
        label="Palette"
        value={
          <PalettePicker
            onChange={(next) => {
              setPalette(next);
              savePalette(next);
            }}
            value={palette}
          />
        }
      />
      <ListRow
        label="Mode"
        value={
          <SelectValue
            choices={MODES}
            label="Mode"
            onChange={setTheme}
            value={theme ?? "system"}
          />
        }
      />
    </ListGroup>
  );
}

const STUDY_ROWS: readonly StudyOptionKey[] = [
  "round-length",
  "daily-goal",
  "target-recall",
];

function Study() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const profileQuery = useQuery(orpc.profile.get.queryOptions());
  const { data: profile } = profileQuery;
  const { data: billing } = useQuery(orpc.billing.status.queryOptions());
  const { data: session } = authClient.useSession();
  // Type and Listen cards are Premium extras: locked, a toggle opens the
  // paywall, and the server leaves them out of rounds either way.
  const locked = premiumLocked(billing);
  const toPaywall = () =>
    navigate({ search: { from: "cards" }, to: "/premium" });
  const onSuccess = (next: NonNullable<typeof profile>) => {
    queryClient.setQueryData(orpc.profile.get.queryKey(), next);
    void queryClient.invalidateQueries({ queryKey: orpc.study.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.progress.key() });
  };
  const update = useMutation(
    orpc.profile.update.mutationOptions({
      onError: (error) =>
        isPremiumRequired(error) ? toPaywall() : toast.error(error.message),
      onSuccess,
    })
  );
  const reset = useMutation(
    orpc.profile.resetLevel.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: (next) => {
        onSuccess(next);
        toast.success("Level estimate reset");
      },
    })
  );
  if (cannotLoad(profileQuery)) {
    return <LoadNotice compact query={profileQuery} />;
  }
  if (!profile) {
    return <Skeleton className="h-[200px] w-full rounded-2xl" />;
  }
  // Show the picked value straight away, before the server confirms it.
  const shown = update.isPending
    ? {
        ...profile,
        ...update.variables,
        reminders: {
          email: update.variables.emailReminders ?? profile.reminders.email,
          hour: update.variables.reminderHour ?? profile.reminders.hour,
        },
        tuning: {
          ...profile.tuning,
          on: update.variables.fsrsTuned ?? profile.tuning.on,
        },
      }
    : profile;
  const footer = profile.level ? (
    <>
      You know roughly the top {roughRank(profile.level.frontier)} words.{" "}
      <button
        className="text-primary font-medium hover:underline disabled:opacity-50"
        disabled={reset.isPending}
        onClick={() => reset.mutate({})}
        type="button"
      >
        Reset estimate
      </button>
    </>
  ) : (
    "Your level shows up after a round or two of new words."
  );
  return (
    <>
      <ListGroup footer={footer} header="Study">
        {STUDY_ROWS.map((key) => {
          const option = STUDY_OPTIONS[key];
          return (
            <ListRow
              key={key}
              label={option.title}
              value={
                <SelectValue
                  choices={option.choices}
                  label={option.title}
                  onChange={(value) => update.mutate(option.write(value))}
                  value={option.read(shown)}
                />
              }
            />
          );
        })}
      </ListGroup>
      <ListGroup footer={TUNING_FOOTER} header="Schedule">
        <ToggleRow
          checked={shown.tuning.on}
          detail={tuningDetail(profile.tuning)}
          label={TUNING_LABEL}
          onChange={(fsrsTuned) => update.mutate({ fsrsTuned })}
        />
      </ListGroup>
      <ListGroup footer={EMAIL_REMINDER_FOOTER} header="Reminders">
        <ToggleRow
          checked={shown.reminders.email}
          detail={emailReminderDetail(
            shown.reminders,
            session?.user.emailVerified ?? true
          )}
          label={EMAIL_REMINDER_LABEL}
          onChange={(emailReminders) => update.mutate({ emailReminders })}
        />
        {shown.reminders.email ? (
          <ListRow
            label="Time"
            value={
              <SelectValue
                choices={reminderHours(shown.reminders.hour)}
                label="Reminder time"
                onChange={(value) =>
                  update.mutate({ reminderHour: Number(value) })
                }
                value={String(shown.reminders.hour)}
              />
            }
          />
        ) : null}
      </ListGroup>
      <ListGroup
        footer="Type and Listen cards mix into reviews of words you know well. Typing takes Latin letters too."
        header="Cards"
      >
        <ToggleRow
          checked={shown.autoplay}
          label="Play audio automatically"
          onChange={(autoplay) => update.mutate({ autoplay })}
        />
        <ToggleRow
          checked={shown.typeAnswers && !locked}
          detail={
            locked
              ? "Premium · See the meaning, type the Russian"
              : "See the meaning, type the Russian"
          }
          label="Type answers"
          onChange={(typeAnswers) =>
            locked ? toPaywall() : update.mutate({ typeAnswers })
          }
        />
        <ToggleRow
          checked={shown.listenCards && !locked}
          detail={
            locked
              ? "Premium · Hear the word, pick its meaning"
              : "Hear the word, pick its meaning"
          }
          label="Listen cards"
          onChange={(listenCards) =>
            locked ? toPaywall() : update.mutate({ listenCards })
          }
        />
      </ListGroup>
    </>
  );
}

/** Keeps a week of rounds in this browser, for studying without a connection. */
function OfflineStudy() {
  const data = useOfflineData(offlineStore);
  const online = useOnline();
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
      toast.error("Couldn’t download your words", {
        description: "Check your connection and try again.",
      });
    }
    setBusy(false);
  };
  return (
    <ListGroup footer={offlineStudyFooter("this browser")}>
      <ToggleRow
        checked={pack !== null || busy}
        detail={offlineStudyDetail(pack, busy, "this browser")}
        disabled={busy || !(pack || online)}
        label={OFFLINE_STUDY_LABEL}
        onChange={set}
      />
    </ListGroup>
  );
}

/** Typing DELETE confirms; learning data is deleted too (§7.8). */
function DeleteDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const remove = useMutation(
    orpc.profile.deleteAccount.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async () => {
        await forgetOffline(offlineStore);
        await authClient.signOut().catch(() => null);
        analytics().reset();
        queryClient.clear();
        await navigate({ replace: true, to: "/" });
      },
    })
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const close = () => {
    dialog.current?.close();
    onClose();
  };
  return (
    <dialog
      aria-labelledby="delete-title"
      className="bg-card text-foreground shadow-raised backdrop:bg-background/80 m-auto grid w-[calc(100%-2rem)] max-w-sm gap-4 rounded-[24px] p-6 backdrop:backdrop-blur-sm"
      onCancel={close}
      ref={dialog}
    >
      <h2 className="text-xl font-semibold" id="delete-title">
        Delete your account?
      </h2>
      <p className="text-muted-foreground">
        This deletes your account and everything you’ve learned here: words,
        reviews and streaks. It can’t be undone.
      </p>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (typed === "DELETE") {
            remove.mutate({ confirm: "DELETE" });
          }
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="confirm-delete">Type DELETE to confirm</Label>
          <Input
            autoCapitalize="characters"
            autoComplete="off"
            id="confirm-delete"
            onChange={(event) => setTyped(event.target.value)}
            value={typed}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button onClick={close} type="button" variant="outline">
            Keep it
          </Button>
          <Button
            disabled={typed !== "DELETE" || remove.isPending}
            type="submit"
            variant="destructive"
          >
            Delete
          </Button>
        </div>
      </form>
    </dialog>
  );
}

function AccountActions() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  if (!session) {
    return null;
  }
  const downloadData = async () => {
    setExporting(true);
    try {
      const data = await client.profile.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rooted-russian-data-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Couldn’t prepare your data. Try again in a moment.");
    }
    setExporting(false);
  };
  return (
    <>
      <ListGroup>
        <ListRow
          label="Sign out"
          onClick={async () => {
            await leaveOffline(client, offlineStore);
            await authClient.signOut();
            analytics().reset();
            queryClient.clear();
            await navigate({ to: "/" });
          }}
          tone="primary"
        />
        <ListRow
          label={exporting ? "Preparing your data…" : "Download my data"}
          onClick={exporting ? undefined : downloadData}
          tone="primary"
        />
        <ListRow
          label="Delete account"
          onClick={() => setDeleting(true)}
          tone="danger"
        />
      </ListGroup>
      {deleting ? <DeleteDialog onClose={() => setDeleting(false)} /> : null}
    </>
  );
}

/** Settings (spec §7.8, deck redesign): grouped rows, choices in place. */
function SettingsPage() {
  const { data: session } = authClient.useSession();
  const signedIn = Boolean(session);
  const { data: premium } = useQuery(orpc.billing.status.queryOptions());
  return (
    <AppShell wide>
      <div className="mx-auto grid max-w-xl gap-[26px] pt-2 pb-10 lg:mx-0 lg:max-w-5xl lg:grid-cols-2 lg:items-start lg:gap-x-12">
        <div className="lg:col-span-2">
          <PageHeader title="Settings" />
        </div>
        {/* Desktops: account and study on the left, the rest on the right. */}
        <div className="contents lg:grid lg:gap-[26px]">
          <Profile />
          <ListGroup>
            <ListRow
              chevron
              detail={premiumRow(premium).detail}
              label="Rooted Premium"
              leading={
                <span className="bg-primary text-primary-foreground grid size-[30px] shrink-0 place-items-center rounded-[8px]">
                  <Sparkles aria-hidden className="size-[17px]" />
                </span>
              }
              search={{ from: "settings" }}
              to="/premium"
              value={premiumRow(premium).value}
            />
          </ListGroup>
          <Appearance />
          <Study />
          <OfflineStudy />
        </div>
        <div className="contents lg:grid lg:gap-[26px]">
          <ListGroup>
            <ListRow chevron label="The alphabet" to="/alphabet" />
          </ListGroup>
          <Recordings />
          {signedIn ? <Devices /> : null}
          <AccountActions />
        </div>
      </div>
    </AppShell>
  );
}
