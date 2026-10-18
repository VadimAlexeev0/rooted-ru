import type { OfflinePack } from "./round";

// Offline study's wording, shared by web ("this browser") and native
// ("this phone") so Settings, Today and the end of a round agree.

export const OFFLINE_STUDY_LABEL = "Study offline";

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long" });

export const offlineStudyFooter = (device: string) =>
  `Study rounds without a connection on ${device}. They count toward your streak and schedule once you’re back online, and the words refresh by themselves.`;

/** The switch's detail line: what's kept, or what turning it on does. */
export function offlineStudyDetail(
  pack: OfflinePack | null,
  busy: boolean,
  device: string
) {
  if (busy) {
    return "Downloading…";
  }
  if (pack) {
    return `${pack.words.length} words, ready until ${WEEKDAY.format(pack.until)}`;
  }
  return `Keeps a week of words on ${device}`;
}

export const offlineBannerLine = (ready: boolean) =>
  ready
    ? "You’re offline. Rounds you study now sync when you’re back."
    : "You’re offline. Turn on Study offline in Settings to keep studying without a connection.";

export const offlineRoundLine = (device: string, waiting: number) =>
  `Rounds you study now are saved on ${device} and count once you’re back online.${waiting > 0 ? ` ${waiting} ${waiting === 1 ? "round" : "rounds"} waiting to sync.` : ""}`;

export const offlineSavedLine = (device: string) =>
  `Saved on ${device}. It counts toward your streak and schedule once you’re back online.`;
