// Text to speech for word audio (plan M9, §8). Two providers behind one
// interface: Google's Gemini TTS called directly (AI Studio key) or the same
// models on Replicate. Nothing here runs unless a stage sets TTS_PROVIDER.

export const TTS_PROVIDERS = ["google", "replicate"] as const;
export type TtsProvider = (typeof TTS_PROVIDERS)[number];

/** Each provider's model when TTS_MODEL is empty. */
export const DEFAULT_TTS_MODEL: Record<TtsProvider, string> = {
  google: "gemini-3.8-flash-tts",
  replicate: "google/gemini-3.1-flash-tts",
};

export interface TtsConfig {
  provider: TtsProvider;
  apiKey: string;
  /** e.g. "gemini-3.8-flash-tts" (Google) or "google/gemini-3.1-flash-tts" (Replicate). */
  model: string;
  /** A prebuilt voice name, e.g. "Kore". */
  voice: string;
  /** A style direction ("a calm native teacher..."), or null for none. */
  style: string | null;
}

export interface Speech {
  /** WAV, 16-bit mono. */
  wav: Uint8Array;
  durationMs: number;
  usage: { inputTokens: number; outputTokens: number };
}

export type Speak = (text: string) => Promise<Speech>;

/** Gemini TTS bills 25 audio tokens per second of speech. */
export const AUDIO_TOKENS_PER_SECOND = 25;

/**
 * US dollars per 1M tokens (input, audio output), as listed on 16 Oct 2026.
 * 3.8 Flash TTS is on an introductory price until 31 Dec 2026, then $18.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  "google/gemini-3.1-flash-tts": { input: 2, output: 40 },
  "google:gemini-3.1-flash-tts-preview": { input: 1, output: 20 },
  "google:gemini-3.8-flash-lite-tts": { input: 0.5, output: 6 },
  "google:gemini-3.8-flash-tts": { input: 0.5, output: 9 },
};

export function ttsPrice(config: Pick<TtsConfig, "provider" | "model">) {
  const key =
    config.provider === "google" ? `google:${config.model}` : config.model;
  // Unknown models are priced like the dearest one, so estimates err high.
  return PRICES[key] ?? { input: 2, output: 40 };
}

export function ttsCost(
  config: Pick<TtsConfig, "provider" | "model">,
  usage: Speech["usage"]
): number {
  const price = ttsPrice(config);
  return (
    (usage.inputTokens * price.input + usage.outputTokens * price.output) /
    1_000_000
  );
}

const SAMPLE_RATE = 24_000;

/** Wraps raw 16-bit mono PCM in a WAV header. */
export function pcmToWav(
  pcm: Uint8Array,
  sampleRate = SAMPLE_RATE
): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const ascii = (offset: number, text: string) => {
    for (const [index, char] of [...text].entries()) {
      view.setUint8(offset + index, char.codePointAt(0) ?? 0);
    }
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  const out = new Uint8Array(44 + pcm.byteLength);
  out.set(new Uint8Array(header), 0);
  out.set(pcm, 44);
  return out;
}

/** Length of a 16-bit mono WAV, from its header. */
export function wavDurationMs(wav: Uint8Array): number {
  if (wav.byteLength < 44) {
    return 0;
  }
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const byteRate = view.getUint32(28, true) || SAMPLE_RATE * 2;
  return Math.round(((wav.byteLength - 44) / byteRate) * 1000);
}

function fromBase64(data: string): Uint8Array {
  const binary = atob(data);
  const out = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    out[index] = binary.codePointAt(index) ?? 0;
  }
  return out;
}

const tokensFor = (durationMs: number) =>
  Math.ceil((durationMs / 1000) * AUDIO_TOKENS_PER_SECOND);

/** Gemini TTS through Google's Interactions API. */
function googleSpeak(config: TtsConfig, fetcher: typeof fetch): Speak {
  // The 3.1 preview rejects style annotations, so its style goes in the text.
  const inlineStyle = config.model.includes("3.1");
  return async (text) => {
    const spoken =
      config.style && inlineStyle ? `${config.style}: ${text}` : text;
    const content = {
      text: spoken,
      type: "text",
      ...(config.style && !inlineStyle
        ? { annotations: [{ style: config.style, type: "speech_metadata" }] }
        : {}),
    };
    const response = await fetcher(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        body: JSON.stringify({
          generation_config: { speech_config: [{ voice: config.voice }] },
          input: [{ content: [content], type: "user_input" }],
          model: config.model,
          response_format: { type: "audio" },
        }),
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": config.apiKey,
        },
        method: "POST",
      }
    );
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`tts ${response.status}: ${body.slice(0, 300)}`);
    }
    const body = (await response.json()) as {
      steps?: {
        content?: { type?: string; data?: string; mime_type?: string }[];
      }[];
      usage?: { total_input_tokens?: number; total_output_tokens?: number };
    };
    const audio = (body.steps ?? [])
      .flatMap((step) => step.content ?? [])
      .findLast((part) => part.type === "audio" && part.data);
    if (!audio?.data) {
      throw new Error("tts returned no audio");
    }
    const bytes = fromBase64(audio.data);
    const wav = audio.mime_type?.startsWith("audio/wav")
      ? bytes
      : pcmToWav(bytes);
    const durationMs = wavDurationMs(wav);
    return {
      durationMs,
      usage: {
        inputTokens: body.usage?.total_input_tokens ?? 0,
        outputTokens: body.usage?.total_output_tokens ?? tokensFor(durationMs),
      },
      wav,
    };
  };
}

/** The same models on Replicate (pay-per-use, no Google account needed). */
function replicateSpeak(config: TtsConfig, fetcher: typeof fetch): Speak {
  const headers = {
    Authorization: `Bearer ${config.apiKey}`,
    "Content-Type": "application/json",
  };
  return async (text) => {
    const response = await fetcher(
      `https://api.replicate.com/v1/models/${config.model}/predictions`,
      {
        body: JSON.stringify({
          input: {
            language_code: "ru-RU",
            text,
            voice: config.voice,
            ...(config.style ? { prompt: config.style } : {}),
          },
        }),
        headers: { ...headers, "Cancel-After": "2m", Prefer: "wait=60" },
        method: "POST",
      }
    );
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`tts ${response.status}: ${body.slice(0, 300)}`);
    }
    const prediction = (await response.json()) as {
      status?: string;
      output?: string | string[];
      error?: string;
    };
    const url = Array.isArray(prediction.output)
      ? prediction.output[0]
      : prediction.output;
    if (prediction.status !== "succeeded" || !url) {
      throw new Error(`tts ${prediction.status}: ${prediction.error ?? ""}`);
    }
    const audio = await fetcher(url, { headers });
    const wav = new Uint8Array(await audio.arrayBuffer());
    const durationMs = wavDurationMs(wav);
    return {
      durationMs,
      // Replicate doesn't report tokens; Gemini bills by length.
      usage: {
        inputTokens: Math.ceil(text.length / 2),
        outputTokens: tokensFor(durationMs),
      },
      wav,
    };
  };
}

export function ttsSpeak(
  config: TtsConfig,
  fetcher: typeof fetch = fetch
): Speak {
  return config.provider === "google"
    ? googleSpeak(config, fetcher)
    : replicateSpeak(config, fetcher);
}

/** A short label for /admin and the run row: "google gemini-3.8-flash-tts, Kore". */
export const ttsLabel = (config: Omit<TtsConfig, "apiKey">) =>
  `${config.provider} ${config.model}, ${config.voice}${config.style ? ", styled" : ""}`;

/** The folder a voice's clips live under in the audio bucket. */
export const voiceFolder = (config: Omit<TtsConfig, "apiKey">) =>
  `${config.provider}-${config.model}-${config.voice}`
    .toLowerCase()
    .replaceAll(/[^a-z0-9.-]+/gu, "-");
