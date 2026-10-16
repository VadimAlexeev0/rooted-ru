import { DEFAULT_TTS_MODEL } from "@rooted-ru/api/ai/tts";
import type { TtsConfig } from "@rooted-ru/api/ai/tts";
import type { AudioStore } from "@rooted-ru/api/context";

// The stage's word-audio voice (plan M9), from its env. Null unless
// TTS_PROVIDER names a provider whose key is set, so nothing is recorded by
// default.

interface VoiceEnv {
  TTS_PROVIDER?: string;
  TTS_MODEL?: string;
  TTS_VOICE?: string;
  TTS_STYLE?: string;
  GEMINI_API_KEY?: string;
  REPLICATE_API_TOKEN?: string;
}

export function voiceConfig(env: VoiceEnv): TtsConfig | null {
  const provider = env.TTS_PROVIDER;
  if (provider !== "google" && provider !== "replicate") {
    return null;
  }
  const apiKey =
    provider === "google" ? env.GEMINI_API_KEY : env.REPLICATE_API_TOKEN;
  if (!apiKey) {
    return null;
  }
  return {
    apiKey,
    model: env.TTS_MODEL || DEFAULT_TTS_MODEL[provider],
    provider,
    style: env.TTS_STYLE || null,
    voice: env.TTS_VOICE || "Kore",
  };
}

/** Clips in the audio R2 bucket. */
export function audioStore(bucket: R2Bucket): AudioStore {
  return {
    async delete(keys) {
      if (keys.length > 0) {
        await bucket.delete(keys);
      }
    },
    async put(key, wav) {
      await bucket.put(key, wav, {
        httpMetadata: {
          cacheControl: "public, max-age=31536000, immutable",
          contentType: "audio/wav",
        },
      });
    },
  };
}
