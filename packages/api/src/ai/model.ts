import Anthropic from "@anthropic-ai/sdk";

// The text model (plan §8): Claude Haiku 5.5 over the Anthropic Messages API,
// with its Message Batches API for large runs. DeepSeek V4.1 Flash stays
// selectable by model id, but the prompt is written for Haiku.

export type Reasoning = "low" | "medium" | "high";

export interface ModelConfig {
  apiKey: string;
  model: string;
  /** Thinking effort; undefined turns thinking off. */
  reasoning?: Reasoning;
}

/**
 * Claude Haiku 5.5 at high effort: in the 48-word trial (17 Oct 2026) it gave
 * clearly better notes and card choices than medium, and cost about a third
 * of DeepSeek with low thinking. The prompt is written for it.
 */
export const DEFAULT_MODEL = "claude-haiku-5-5";
export const DEFAULT_REASONING: Reasoning = "high";

/** Reads AI_REASONING ("off", "low", "medium", "high"); anything else is the default. */
export function reasoningOf(value?: string): Reasoning | undefined {
  if (value === "off") {
    return undefined;
  }
  return value === "low" || value === "medium" ? value : DEFAULT_REASONING;
}

export const isAnthropic = (model: string) => model.startsWith("claude-");

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface ChatResult {
  content: string;
  usage: Usage;
  /** What the call cost, at the provider's price (half for batched calls). */
  costUsd: number;
  /**
   * Set when the model's safeguards declined the request: the refusal
   * category, or "unspecified". `content` is then empty.
   */
  refused?: string;
  /** The answer hit the output cap, so it is cut off and won't parse. */
  truncated?: boolean;
  /** The provider's stop reason, kept with the stored response. */
  stopReason?: string;
}

/** Sends one request that must answer in json, and returns its text. */
export type Chat = (system: string, user: string) => Promise<ChatResult>;

/**
 * List prices in US dollars per 1M tokens, by model id prefix. Thinking is
 * billed as output. DeepSeek is priced at peak (off-peak is half) and
 * neither assumes cache hits, so estimates err high.
 */
const FALLBACK_PRICE = { input: 0.3, model: "deepseek-flash", output: 1.2 };
const PRICES: { model: string; input: number; output: number }[] = [
  { input: 0.1, model: "claude-haiku-5-5", output: 0.5 },
  FALLBACK_PRICE,
];

/**
 * Price for a model id, or for a run's label ("claude-haiku-5-5, thinking
 * low"). An unknown model is priced like DeepSeek, the dearest known one, so
 * estimates err high.
 */
export function priceOf(model: string) {
  return (
    PRICES.find((price) => model.startsWith(price.model)) ?? FALLBACK_PRICE
  );
}

/** Anthropic's Message Batches API charges half. */
export const BATCH_DISCOUNT = 0.5;

export function costOf(
  usage: Usage,
  model: string = DEFAULT_MODEL,
  batched = false
): number {
  const price = priceOf(model);
  const full =
    (usage.inputTokens * price.input + usage.outputTokens * price.output) /
    1_000_000;
  return batched ? full * BATCH_DISCOUNT : full;
}

/** The run label shown in /admin and kept on each run. */
export const modelLabel = (model: string, reasoning?: Reasoning) =>
  `${model}, thinking ${reasoning ?? "off"}`;

export function deepseekChat(
  config: ModelConfig,
  fetcher: typeof fetch = fetch
): Chat {
  return async (system, user) => {
    const response = await fetcher(
      "https://api.deepseek.com/chat/completions",
      {
        body: JSON.stringify({
          max_tokens: config.reasoning ? 32_000 : 8000,
          messages: [
            { content: system, role: "system" },
            { content: user, role: "user" },
          ],
          model: config.model,
          response_format: { type: "json_object" },
          ...(config.reasoning
            ? {
                // DeepSeek has no "medium".
                reasoning_effort: config.reasoning === "high" ? "high" : "low",
                thinking: { type: "enabled" },
              }
            : { thinking: { type: "disabled" } }),
        }),
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        method: "POST",
      }
    );
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`model ${response.status}: ${text.slice(0, 300)}`);
    }
    const body = (await response.json()) as {
      choices?: { message?: { content?: string | null } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const usage = {
      inputTokens: body.usage?.prompt_tokens ?? 0,
      outputTokens: body.usage?.completion_tokens ?? 0,
    };
    return {
      content: body.choices?.[0]?.message?.content ?? "",
      costUsd: costOf(usage, config.model),
      usage,
    };
  };
}

type AnthropicConfig = ModelConfig & { schema: Record<string, unknown> };

/**
 * Claude Haiku 5.5's own output limit (the models API, Oct 2026). Long
 * thinking on a hard word can run far past a typical answer, and a cut-off
 * answer is wasted, so the cap is as high as the model allows; the run's
 * spend limit is what bounds cost.
 */
const MAX_OUTPUT_TOKENS = 128_000;

/**
 * One Claude request. The answer is held to `schema` by the API's structured
 * outputs, so it always parses. Adaptive thinking at the configured effort;
 * "off" disables it (Haiku 5.5 allows that up to "high").
 */
function anthropicParams(
  config: AnthropicConfig,
  system: string,
  user: string,
  cacheTtl: "5m" | "1h" = "5m"
): Anthropic.MessageCreateParamsNonStreaming {
  return {
    max_tokens: MAX_OUTPUT_TOKENS,
    messages: [{ content: user, role: "user" }],
    model: config.model,
    output_config: {
      format: { schema: config.schema, type: "json_schema" },
      ...(config.reasoning ? { effort: config.reasoning } : {}),
    },
    // The prompt is the same for every request, so it is cached: later
    // requests read it at a tenth of the price. Message batches take longer
    // than five minutes, so they keep it for an hour.
    system: [
      {
        cache_control: { ttl: cacheTtl, type: "ephemeral" },
        text: system,
        type: "text",
      },
    ],
    thinking: config.reasoning ? { type: "adaptive" } : { type: "disabled" },
  };
}

/** Reads a Claude reply, refusals included. Haiku 5.5 has no server-side fallback. */
function anthropicResult(
  message: Anthropic.Message,
  model: string,
  batched: boolean
): ChatResult {
  const { usage } = message;
  const counted = {
    inputTokens:
      usage.input_tokens +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0),
    outputTokens: usage.output_tokens,
  };
  // Cache writes cost 1.25 times the input price (2 times for the one-hour
  // cache) and cache reads 0.1 times; `counted` priced them all at 1.
  const written = usage.cache_creation_input_tokens ?? 0;
  const writtenHour = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const cacheAdjustment = costOf(
    {
      inputTokens:
        (written - writtenHour) * 0.25 +
        writtenHour * 1 -
        (usage.cache_read_input_tokens ?? 0) * 0.9,
      outputTokens: 0,
    },
    model,
    batched
  );
  const costUsd = costOf(counted, model, batched) + cacheAdjustment;
  const stopReason = message.stop_reason ?? "unknown";
  if (message.stop_reason === "refusal") {
    return {
      content: "",
      costUsd,
      refused: message.stop_details?.category ?? "unspecified",
      stopReason,
      usage: counted,
    };
  }
  return {
    content: message.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join(""),
    costUsd,
    stopReason,
    ...(message.stop_reason === "max_tokens" ? { truncated: true } : {}),
    usage: counted,
  };
}

const anthropicClient = (config: ModelConfig, fetcher?: typeof fetch) =>
  new Anthropic({
    apiKey: config.apiKey,
    ...(fetcher ? { fetch: fetcher } : {}),
  });

/** Claude over the Messages API, streamed so a long thinking answer can't time out. */
export function anthropicChat(
  config: AnthropicConfig,
  fetcher?: typeof fetch
): Chat {
  const client = anthropicClient(config, fetcher);
  return async (system, user) => {
    const message = await client.messages
      .stream(anthropicParams(config, system, user))
      .finalMessage();
    return anthropicResult(message, config.model, false);
  };
}

/** One request in a message batch. */
export interface BatchRequest {
  id: string;
  system: string;
  user: string;
}

/**
 * Claude's Message Batches API: half price, answered within 24 hours
 * (usually far sooner). `results` maps each request id to its answer, or to
 * null when it errored or expired, so the caller can send it again.
 */
export interface Batches {
  submit: (requests: BatchRequest[]) => Promise<string>;
  ended: (batchId: string) => Promise<boolean>;
  results: (batchId: string) => Promise<Map<string, BatchOutcome>>;
  cancel: (batchId: string) => Promise<void>;
}

/**
 * One request's result: the answer, or why there is none ("expired",
 * "canceled", or "errored: invalid_request_error …"). Failed requests are
 * not billed.
 */
export type BatchOutcome = ChatResult | { failed: string };

export function anthropicBatches(
  config: AnthropicConfig,
  fetcher?: typeof fetch
): Batches {
  const client = anthropicClient(config, fetcher);
  return {
    async cancel(batchId) {
      await client.messages.batches.cancel(batchId);
    },
    async ended(batchId) {
      const batch = await client.messages.batches.retrieve(batchId);
      return batch.processing_status === "ended";
    },
    async results(batchId) {
      const out = new Map<string, BatchOutcome>();
      for await (const entry of await client.messages.batches.results(
        batchId
      )) {
        const { result } = entry;
        if (result.type === "succeeded") {
          out.set(
            entry.custom_id,
            anthropicResult(result.message, config.model, true)
          );
        } else if (result.type === "errored") {
          const { error } = result.error;
          out.set(entry.custom_id, {
            failed: `errored: ${error.type} ${error.message}`.slice(0, 500),
          });
        } else {
          out.set(entry.custom_id, { failed: result.type });
        }
      }
      return out;
    },
    async submit(requests) {
      const batch = await client.messages.batches.create({
        requests: requests.map((request) => ({
          custom_id: request.id,
          params: anthropicParams(config, request.system, request.user, "1h"),
        })),
      });
      return batch.id;
    },
  };
}

/** The chat for a model id: Anthropic for "claude-…", DeepSeek otherwise. */
export function createChat(config: AnthropicConfig): Chat {
  return isAnthropic(config.model)
    ? anthropicChat(config)
    : deepseekChat(config);
}
