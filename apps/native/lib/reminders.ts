import Constants, { ExecutionEnvironment } from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// The daily study reminder (product spec §7.1), a local notification on
// this device. Its time lives on the device too, since that's where it rings.

const KEY = "rootedrussian.reminder";

// Expo Go on Android ships without the notifications module and throws as
// soon as it loads, so there reminders are simply unavailable. Elsewhere it
// loads on first use.
export const remindersSupported = !(
  Platform.OS === "android" &&
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient
);

const notifications = () => {
  if (!remindersSupported) {
    throw new Error("Reminders need a development or store build.");
  }
  return import("expo-notifications");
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

/**
 * Asks for permission and schedules one reminder a day. Returns false when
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
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.scheduleNotificationAsync({
      content: {
        body: "A few minutes keeps your words rooted.",
        title: name ? `${name}, your round is ready` : "Your round is ready",
      },
      trigger: {
        channelId: CHANNEL,
        hour: time.hour,
        minute: time.minute,
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
      },
    });
    await SecureStore.setItemAsync(KEY, JSON.stringify(time));
    return true;
  } catch {
    return false;
  }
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

export async function currentReminder(): Promise<ReminderTime | null> {
  try {
    const stored = await SecureStore.getItemAsync(KEY);
    return stored ? (JSON.parse(stored) as ReminderTime) : null;
  } catch {
    return null;
  }
}
