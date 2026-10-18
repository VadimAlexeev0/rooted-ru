import { displayName } from "@rooted-ru/client/account/name";
import { reminderHours } from "@rooted-ru/client/account/reminders";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams } from "expo-router";
import { Skeleton, useToast } from "heroui-native";
import { Check } from "lucide-react-native";
import { useState } from "react";

import { Icon } from "@/components/ui/icon";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Screen } from "@/components/ui/screen";
import { currentAppearance, setAppearance } from "@/lib/appearance";
import type { Appearance } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { haptic } from "@/lib/haptics";
import {
  cancelReminder,
  currentReminder,
  formatTime,
  REMINDER_PRESETS,
  scheduleReminder,
} from "@/lib/reminders";
import {
  isStudyOption,
  REMINDER_KEY,
  STUDY_OPTIONS,
} from "@/lib/settings-options";
import type {
  Choice,
  StudyOption,
  StudyOptionKey,
} from "@/lib/settings-options";
import { orpc } from "@/utils/orpc";

const tick = (
  <Icon
    colorClassName="accent-primary"
    icon={Check}
    size={20}
    strokeWidth={2.25}
  />
);

/** A page of choices with a tick on the current one. */
function Choices({
  choices,
  footer,
  onChoose,
  title,
  value,
}: {
  title: string;
  footer?: string;
  choices: readonly Choice[];
  value: string | undefined;
  onChoose: (value: string) => void;
}) {
  return (
    <Screen back title={title}>
      {value === undefined ? (
        <Skeleton className="h-44 w-full rounded-[16px]" />
      ) : (
        <ListGroup footer={footer}>
          {choices.map((choice) => (
            <ListRow
              accessory={choice.value === value ? tick : undefined}
              detail={choice.detail}
              key={choice.value}
              label={choice.label}
              onPress={() => {
                haptic.select();
                onChoose(choice.value);
              }}
            />
          ))}
        </ListGroup>
      )}
    </Screen>
  );
}

/** The value a pending update is setting, in the option's own terms. */
function pickedValue(
  update: { isPending: boolean; variables?: Record<string, unknown> },
  option: StudyOption
) {
  if (!(update.isPending && update.variables)) {
    return;
  }
  return option.choices.find((choice) => {
    const patch = option.write(choice.value) as Record<string, unknown>;
    return Object.entries(patch).every(
      ([key, next]) => update.variables?.[key] === next
    );
  })?.value;
}

function StudyChoice({ optionKey }: { optionKey: StudyOptionKey }) {
  const option: StudyOption = STUDY_OPTIONS[optionKey];
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: profile } = useQuery(orpc.profile.get.queryOptions());
  const update = useMutation(
    orpc.profile.update.mutationOptions({
      onError: (error) =>
        toast.show({ label: error.message, variant: "danger" }),
      onSuccess: async (next) => {
        queryClient.setQueryData(orpc.profile.get.queryKey(), next);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: orpc.study.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.progress.key() }),
        ]);
      },
    })
  );
  // Show the tapped choice straight away; the server confirms it.
  const value =
    pickedValue(update, option) ?? (profile ? option.read(profile) : undefined);
  return (
    <Choices
      choices={option.choices}
      footer={option.footer}
      onChoose={(next) => update.mutate(option.write(next))}
      title={option.title}
      value={value}
    />
  );
}

const MODES: readonly Choice[] = [
  { detail: "Follows your phone", label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
];

function ModeChoice() {
  const [mode, setMode] = useState<Appearance>(
    () => currentAppearance().appearance
  );
  return (
    <Choices
      choices={MODES}
      onChoose={async (next) => {
        setMode(next as Appearance);
        await setAppearance(next as Appearance);
      }}
      title="Mode"
      value={mode}
    />
  );
}

const OFF = "off";

const REMINDERS: readonly Choice[] = [
  ...REMINDER_PRESETS.map((preset) => ({
    detail: preset.hint,
    label: preset.label,
    value: formatTime(preset.time),
  })),
  { label: "Off", value: OFF },
];

function ReminderChoice() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: session } = authClient.useSession();
  const reminder = useQuery({
    queryFn: currentReminder,
    queryKey: REMINDER_KEY,
  });
  const current = reminder.data ? formatTime(reminder.data) : OFF;
  return (
    <Choices
      choices={REMINDERS}
      footer="One gentle notification a day, on this phone."
      onChoose={async (next) => {
        const preset = REMINDER_PRESETS.find(
          (each) => formatTime(each.time) === next
        );
        if (preset) {
          const scheduled = await scheduleReminder(
            preset.time,
            (session && displayName(session.user)) ?? undefined
          );
          if (!scheduled) {
            toast.show({
              description: "Allow notifications for Rooted in Settings.",
              label: "Reminders are off",
            });
          }
        } else {
          await cancelReminder();
        }
        await queryClient.invalidateQueries({ queryKey: REMINDER_KEY });
      }}
      title="Daily reminder"
      value={reminder.isPending ? undefined : current}
    />
  );
}

/** The hour reminder emails go out, in the learner's own time zone. */
function EmailHourChoice() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: profile } = useQuery(orpc.profile.get.queryOptions());
  const update = useMutation(
    orpc.profile.update.mutationOptions({
      onError: (error) =>
        toast.show({ label: error.message, variant: "danger" }),
      onSuccess: (next) => {
        queryClient.setQueryData(orpc.profile.get.queryKey(), next);
      },
    })
  );
  const hour = update.isPending
    ? update.variables.reminderHour
    : profile?.reminders.hour;
  return (
    <Choices
      choices={reminderHours(hour ?? 18)}
      footer="Sent only on days you have words to review and haven’t studied yet."
      onChoose={(next) => update.mutate({ reminderHour: Number(next) })}
      title="Email time"
      value={hour === undefined ? undefined : String(hour)}
    />
  );
}

/** One page per setting that has more choices than fit in a row. */
export default function SettingOption() {
  const { option } = useLocalSearchParams<{ option: string }>();
  if (option === "mode") {
    return <ModeChoice />;
  }
  if (option === "reminder") {
    return <ReminderChoice />;
  }
  if (option === "email-hour") {
    return <EmailHourChoice />;
  }
  if (isStudyOption(option)) {
    return <StudyChoice optionKey={option} />;
  }
  return <Redirect href="/settings" />;
}
