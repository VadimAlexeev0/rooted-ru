// Settings → Devices: a readable name for each signed-in session, from the
// user agent Better Auth stores with it.

const BROWSERS: [RegExp, string][] = [
  [/Edg\//u, "Edge"],
  [/OPR\//u, "Opera"],
  [/Firefox\//u, "Firefox"],
  [/Chrome\//u, "Chrome"],
  [/Safari\//u, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad|iOS/u, "iOS"],
  [/Android/u, "Android"],
  [/Windows/u, "Windows"],
  [/Mac OS X|Macintosh/u, "macOS"],
  [/CrOS/u, "ChromeOS"],
  [/Linux/u, "Linux"],
];

const first = (patterns: [RegExp, string][], text: string) =>
  patterns.find(([pattern]) => pattern.test(text))?.[1];

/** "Chrome on Windows", "Android app", or "Unknown device". */
export function describeDevice(userAgent: string | null | undefined): string {
  const ua = `${userAgent ?? ""}`;
  // The native app's HTTP stacks: OkHttp on Android, CFNetwork on iOS.
  if (/okhttp/iu.test(ua)) {
    return "Android app";
  }
  if (/CFNetwork|Darwin/u.test(ua) && !/Mozilla/u.test(ua)) {
    return "iPhone app";
  }
  const browser = first(BROWSERS, ua);
  const system = first(SYSTEMS, ua);
  if (browser && system) {
    return `${browser} on ${system}`;
  }
  return browser ?? system ?? "Unknown device";
}

// Plain strings rather than Intl.RelativeTimeFormat, which Hermes lacks.
function ago(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
}

/** "Active now", "Active 3 hours ago", "Active yesterday". */
export function lastActive(at: Date | string, now: Date): string {
  const minutes = Math.round((now.getTime() - new Date(at).getTime()) / 60_000);
  if (minutes < 5) {
    return "Active now";
  }
  if (minutes < 60) {
    return `Active ${ago(minutes, "minute")}`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `Active ${ago(hours, "hour")}`;
  }
  const days = Math.round(hours / 24);
  return days === 1 ? "Active yesterday" : `Active ${ago(days, "day")}`;
}
