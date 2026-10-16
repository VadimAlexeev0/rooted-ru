import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import type { AudioPlayer } from "expo-audio";
import * as Speech from "expo-speech";

import { ENV } from "../src/env";

// Hearing a word (deck redesign: the card's speaker button). A recorded clip
// plays when the word has one (plan M9); otherwise the device's own
// text-to-speech does the talking, so it works offline and costs nothing.

const RUSSIAN = /^ru/iu;
const STRESS = /́/gu;

interface VoiceLookup {
  /** The voice to ask for; undefined leaves the choice to the engine. */
  identifier?: string;
  /** False only when the device listed its voices and none is Russian. */
  available: boolean;
}

let lookup: Promise<VoiceLookup> | undefined;

async function findVoice(): Promise<VoiceLookup> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    const russian = voices.filter((each) => RUSSIAN.test(each.language));
    const best =
      russian.find((each) => each.quality === Speech.VoiceQuality.Enhanced) ??
      russian[0];
    // Android can list nothing before its engine warms up: give it the
    // benefit of the doubt rather than hide the button.
    return {
      available: voices.length === 0 || best !== undefined,
      identifier: best?.identifier,
    };
  } catch {
    return { available: true };
  }
}

/**
 * The best Russian voice on this device, looked up once. Enhanced voices
 * sound far more natural where the platform has them.
 */
function russianVoice(): Promise<VoiceLookup> {
  lookup ??= findVoice();
  return lookup;
}

/** Whether this device can speak Russian at all. */
export async function canSpeakRussian(): Promise<boolean> {
  const { available } = await russianVoice();
  return available;
}

/**
 * Says Russian text aloud, a touch slower than conversation. Stress marks
 * are dropped first: engines read the combining accent as a pause.
 */
export async function say(
  text: string,
  events: {
    onStart?: () => void;
    onDone?: () => void;
    /** 1 is the engine's normal pace; "Slowly" asks for about half. */
    rate?: number;
  } = {}
): Promise<void> {
  await Speech.stop();
  const { identifier } = await russianVoice();
  Speech.speak(text.replace(STRESS, ""), {
    language: "ru-RU",
    onDone: events.onDone,
    onError: events.onDone,
    onStart: events.onStart,
    onStopped: events.onDone,
    rate: events.rate ?? 0.85,
    voice: identifier,
  });
}

let player: AudioPlayer | undefined;
let audioMode: Promise<void> | undefined;

function releaseClip() {
  if (player) {
    player.remove();
    player = undefined;
  }
}

export async function stopSpeaking(): Promise<void> {
  releaseClip();
  try {
    await Speech.stop();
  } catch {
    // Nothing was playing.
  }
}

/** How long a clip may take to load before the device voice takes over. */
const LOAD_TIMEOUT_MS = 4000;

/**
 * Plays a recorded clip (a key under the server's /audio/). Resolves false
 * when it can't load in time (offline, missing), so the caller can fall back.
 */
export async function playClip(
  key: string,
  events: { onStart?: () => void; onDone?: () => void; rate?: number } = {}
): Promise<boolean> {
  await stopSpeaking();
  // Play through the iPhone's silent switch, like the device voice does.
  audioMode ??= setAudioModeAsync({ playsInSilentMode: true });
  try {
    await audioMode;
  } catch {
    // The default mode still plays.
  }
  const clip = createAudioPlayer(`${ENV.EXPO_PUBLIC_SERVER_URL}/audio/${key}`);
  player = clip;
  // TTS rates run 0.45 to 1; recordings only slow down a little.
  clip.setPlaybackRate((events.rate ?? 1) < 0.8 ? 0.7 : 1, "high");
  // oxlint-disable-next-line promise/avoid-new -- the player reports by events
  return new Promise((resolve) => {
    // Shared with the timeout below, which is set after the listener.
    const state: { started: boolean; timer?: ReturnType<typeof setTimeout> } = {
      started: false,
    };
    const finish = () => {
      if (player === clip) {
        releaseClip();
      }
    };
    const subscription = clip.addListener("playbackStatusUpdate", (status) => {
      if (status.isLoaded && !state.started) {
        state.started = true;
        clearTimeout(state.timer);
        events.onStart?.();
        resolve(true);
      }
      if (status.didJustFinish) {
        subscription.remove();
        events.onDone?.();
        finish();
      }
    });
    state.timer = setTimeout(() => {
      if (!state.started) {
        subscription.remove();
        finish();
        resolve(false);
      }
    }, LOAD_TIMEOUT_MS);
    clip.play();
  });
}
