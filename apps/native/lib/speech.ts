import * as Speech from "expo-speech";

// Hearing a word (deck redesign: the card's speaker button). The device's own
// text-to-speech does the talking, so it works offline and costs nothing;
// recorded audio can replace it per word later.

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

export async function stopSpeaking(): Promise<void> {
  try {
    await Speech.stop();
  } catch {
    // Nothing was playing.
  }
}
