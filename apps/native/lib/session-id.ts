import { randomUUID } from "expo-crypto";

/** A fresh client-generated study session id (resumable, idempotent). */
export const newSessionId = () => randomUUID();
