import {
  DEFAULT_MODEL,
  anthropicBatches,
  createChat,
  isAnthropic,
  modelLabel,
  reasoningOf,
} from "@rooted-ru/api/ai/model";
import type { Batches, Chat } from "@rooted-ru/api/ai/model";
import { ANSWER_SCHEMA } from "@rooted-ru/api/ai/prompt";

// The stage's text model for AI runs (plan M9). AI_MODEL picks it: a
// "claude-…" id uses ANTHROPIC_API_KEY, anything else DEEPSEEK_API_KEY.

interface TextModelEnv {
  AI_MODEL?: string;
  AI_REASONING?: string;
  ANTHROPIC_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
}

export interface TextModel {
  /** Shown in /admin and kept on each run, so costs can be compared. */
  label: string;
  /** The key's name, for the error when it is missing. */
  keyName: string;
  /** The model id, e.g. "claude-haiku-5-5". */
  model: string;
  chat: Chat | null;
  /** Anthropic's Message Batches API, for large runs. Null for other providers. */
  batches: Batches | null;
}

export function textModel(env: TextModelEnv): TextModel {
  const model = env.AI_MODEL || DEFAULT_MODEL;
  const reasoning = reasoningOf(env.AI_REASONING);
  const keyName = isAnthropic(model) ? "ANTHROPIC_API_KEY" : "DEEPSEEK_API_KEY";
  const apiKey = isAnthropic(model)
    ? env.ANTHROPIC_API_KEY
    : env.DEEPSEEK_API_KEY;
  const config = apiKey
    ? { apiKey, model, reasoning, schema: ANSWER_SCHEMA }
    : null;
  return {
    batches: config && isAnthropic(model) ? anthropicBatches(config) : null,
    chat: config ? createChat(config) : null,
    keyName,
    label: modelLabel(model, reasoning),
    model,
  };
}
