// The text model (plan §8): DeepSeek V4.1 Flash over its OpenAI-compatible
// API. Base URL, key and model are configuration, so the provider stays
// swappable.

export interface ModelConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export const DEFAULT_MODEL: Omit<ModelConfig, "apiKey"> = {
  baseUrl: "https://api.deepseek.com",
  model: "deepseek-flash",
};

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface ChatResult {
  content: string;
  usage: Usage;
}

/** Sends one JSON-mode chat request (no thinking) and returns its content. */
export type Chat = (system: string, user: string) => Promise<ChatResult>;

/**
 * DeepSeek list prices in US dollars per 1M tokens, at peak (off-peak is
 * half). Estimates use peak with no cache hits, so they err high.
 */
export const PRICE_PER_MILLION = { input: 0.3, output: 1.2 };

export function costOf(usage: Usage): number {
  return (
    (usage.inputTokens * PRICE_PER_MILLION.input +
      usage.outputTokens * PRICE_PER_MILLION.output) /
    1_000_000
  );
}

export function deepseekChat(
  config: ModelConfig,
  fetcher: typeof fetch = fetch
): Chat {
  return async (system, user) => {
    const response = await fetcher(`${config.baseUrl}/chat/completions`, {
      body: JSON.stringify({
        max_tokens: 8000,
        messages: [
          { content: system, role: "system" },
          { content: user, role: "user" },
        ],
        model: config.model,
        response_format: { type: "json_object" },
        thinking: { type: "disabled" },
      }),
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      method: "POST",
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`model ${response.status}: ${text.slice(0, 300)}`);
    }
    const body = (await response.json()) as {
      choices?: { message?: { content?: string | null } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    return {
      content: body.choices?.[0]?.message?.content ?? "",
      usage: {
        inputTokens: body.usage?.prompt_tokens ?? 0,
        outputTokens: body.usage?.completion_tokens ?? 0,
      },
    };
  };
}
