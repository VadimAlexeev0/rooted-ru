import { isRunningInExpoGo } from "expo";
import type * as ExpoNotifications from "expo-notifications";
import type { NotificationResponse } from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// The daily study reminder (product spec §7.1), a local notification on
// this device. Its time lives on the device too, since that's where it rings.

const KEY = "rootedrussian.reminder";

// Expo Go on Android ships without the notifications module and throws as
// soon as it loads, so there reminders are simply unavailable. Elsewhere it
// loads on first use, through require: import() asks a production bundle
// for a split chunk, which Expo Go can't fetch. (Expo Go 58 reports itself
// as "bare" in expo-constants, so ask expo directly.)
export const remindersSupported = !(
  Platform.OS === "android" && isRunningInExpoGo()
);

const notifications = () => {
  if (!remindersSupported) {
    throw new Error("Reminders need a development or store build.");
  }
  return Promise.resolve(
    // oxlint-disable-next-line node/global-require, unicorn/prefer-module -- loads on first use, see above
    require("expo-notifications") as typeof ExpoNotifications
  );
};
const CHANNEL = "reminders";

export interface ReminderTime {
  hour: number;
  minute: number;
}

export const REMINDER_PRESETS: readonly {
  label: string;
  hint: string;
  time: ReminderTime;
}[] = [
  { hint: "8:00", label: "Morning", time: { hour: 8, minute: 0 } },
  { hint: "12:30", label: "Lunchtime", time: { hour: 12, minute: 30 } },
  { hint: "18:30", label: "Evening", time: { hour: 18, minute: 30 } },
  { hint: "21:30", label: "Before bed", time: { hour: 21, minute: 30 } },
];

export function formatTime({ hour, minute }: ReminderTime): string {
  return `${hour}:${String(minute).padStart(2, "0")}`;
}

/** Reminders are laid out this many days ahead, one notification each. */
const DAYS_AHEAD = 7;
/** What a reminder carries, so a tap can open a round. */
export const REMINDER_DATA = { open: "round" } as const;

interface Stored extends ReminderTime {
  name?: string;
}

type Notifications = typeof ExpoNotifications;

/**
 * Lays the next week of reminders out as single notifications, so a day
 * already studied can go quiet: a daily repeating trigger can't skip one.
 * Today refreshes the week each time it loads.
 */
async function layOut(
  Notifications: Notifications,
  { hour, minute, name }: Stored,
  skipToday: boolean
) {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const now = new Date();
  for (let day = skipToday ? 1 : 0; day < DAYS_AHEAD; day += 1) {
    const at = new Date(now);
    at.setDate(now.getDate() + day);
    at.setHours(hour, minute, 0, 0);
    if (at <= now) {
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop -- a week of small calls
    await Notifications.scheduleNotificationAsync({
      content: {
        body: "A few minutes keeps your words rooted.",
        data: REMINDER_DATA,
        title: name ? `${name}, your round is ready` : "Your round is ready",
      },
      trigger: {
        channelId: CHANNEL,
        date: at,
        type: Notifications.SchedulableTriggerInputTypes.DATE,
      },
    });
  }
}

/**
 * Asks for permission and schedules the daily reminder. Returns false when
 * the learner declines, so the caller can say reminders are off.
 */
export async function scheduleReminder(
  time: ReminderTime,
  name?: string
): Promise<boolean> {
  try {
    const Notifications = await notifications();
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") {
      return false;
    }
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        importance: Notifications.AndroidImportance.DEFAULT,
        name: "Daily reminder",
      });
    }
    const stored: Stored = { ...time, name };
    await layOut(Notifications, stored, false);
    await SecureStore.setItemAsync(KEY, JSON.stringify(stored));
    return true;
  } catch {
    return false;
  }
}

export async function currentReminder(): Promise<Stored | null> {
  try {
    const stored = await SecureStore.getItemAsync(KEY);
    return stored ? (JSON.parse(stored) as Stored) : null;
  } catch {
    return null;
  }
}

/**
 * Rolls the week of reminders forward, leaving today quiet once a round is
 * in. Does nothing when reminders are off or notifications aren't allowed.
 */
export async function refreshReminder(studiedToday: boolean): Promise<void> {
  if (!remindersSupported) {
    return;
  }
  try {
    const stored = await currentReminder();
    if (!stored) {
      return;
    }
    const Notifications = await notifications();
    const { status } = await Notifications.getPermissionsAsync();
    if (status === "granted") {
      await layOut(Notifications, stored, studiedToday);
    }
  } catch {
    // The reminders already laid out stay.
  }
}

const isReminder = (response: NotificationResponse | null) =>
  (response?.notification.request.content.data as { open?: unknown } | null)
    ?.open === REMINDER_DATA.open;

/**
 * Calls `open` when the learner taps a reminder, including the tap that
 * launched the app. Returns the unsubscribe, or null where reminders
 * aren't available.
 */
export async function onReminderTap(
  open: () => void
): Promise<(() => void) | null> {
  if (!remindersSupported) {
    return null;
  }
  const Notifications = await notifications();
  const launched = await Notifications.getLastNotificationResponseAsync();
  if (isReminder(launched)) {
    await Notifications.clearLastNotificationResponseAsync();
    open();
  }
  const sub = Notifications.addNotificationResponseReceivedListener(
    (response) => {
      if (isReminder(response)) {
        open();
      }
    }
  );
  return () => sub.remove();
}

export async function cancelReminder(): Promise<void> {
  try {
    const Notifications = await notifications();
    await Notifications.cancelAllScheduledNotificationsAsync();
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Nothing was scheduled.
  }
}
