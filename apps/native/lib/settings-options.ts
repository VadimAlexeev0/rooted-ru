export {
  currentLabel,
  isStudyOption,
  STUDY_OPTIONS,
} from "@rooted-ru/client/account/study-options";
export type {
  Choice,
  StudyOption,
  StudyOptionKey,
  StudyProfile,
} from "@rooted-ru/client/account/study-options";

/** Query keys shared by the Settings list and its sub-pages. */
export const REMINDER_KEY = ["settings", "reminder"] as const;
export const SESSIONS_KEY = ["auth", "sessions"] as const;
