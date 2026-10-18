// Settings copy for reminder emails (plan step 9), shared by web and native.
// They go out on the hour, so the choices are whole hours.

export const EMAIL_REMINDER_LABEL = "Email reminders";

export const EMAIL_REMINDER_FOOTER =
  "One short email on days you have words to review and haven’t studied yet. Every email has a link to turn them off.";

export const formatHour = (hour: number) => `${hour}:00`;

/** Every hour from 6:00 to 23:00, plus the learner's own if outside. */
export function reminderHours(current: number) {
  const hours = Array.from({ length: 18 }, (_, at) => at + 6);
  if (!hours.includes(current)) {
    hours.unshift(current);
  }
  return hours.map((hour) => ({
    label: formatHour(hour),
    value: String(hour),
  }));
}

/** The line under the switch. */
export function emailReminderDetail(
  reminders: { email: boolean; hour: number },
  emailVerified: boolean
): string {
  if (reminders.email && !emailVerified) {
    return "Confirm your email to start getting them";
  }
  return reminders.email
    ? `${formatHour(reminders.hour)} your time, on days words are due`
    : "Off";
}
