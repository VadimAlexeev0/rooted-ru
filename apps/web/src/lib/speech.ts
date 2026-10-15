// Hearing a word on the web: the browser's own speech synthesis, with the
// best Russian voice it has. Stress marks are dropped first, since engines
// read the combining accent as a pause.

const STRESS = /́/gu;

let voices: Promise<SpeechSynthesisVoice[]> | undefined;

/** Voices load asynchronously in Chrome; wait for them once. */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  // oxlint-disable-next-line promise/avoid-new -- the voices event has no promise API
  voices ??= new Promise((resolve) => {
    const synth = window.speechSynthesis;
    const ready = synth.getVoices();
    if (ready.length > 0) {
      resolve(ready);
      return;
    }
    synth.addEventListener("voiceschanged", () => resolve(synth.getVoices()), {
      once: true,
    });
    // Some browsers never fire the event; carry on without a choice.
    setTimeout(() => resolve(synth.getVoices()), 1500);
  });
  return voices;
}

export const speechSupported = () =>
  typeof window !== "undefined" && "speechSynthesis" in window;

async function russianVoice() {
  const all = await loadVoices();
  const russian = all.filter((voice) => /^ru/iu.test(voice.lang));
  return {
    available: all.length === 0 || russian.length > 0,
    voice:
      russian.find((voice) => /google|enhanced|premium/iu.test(voice.name)) ??
      russian[0],
  };
}

export async function canSpeakRussian() {
  if (!speechSupported()) {
    return false;
  }
  const { available } = await russianVoice();
  return available;
}

export async function say(
  text: string,
  events: { onStart?: () => void; onDone?: () => void; rate?: number } = {}
) {
  if (!speechSupported()) {
    return;
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const { voice } = await russianVoice();
  const utterance = new SpeechSynthesisUtterance(text.replace(STRESS, ""));
  utterance.lang = "ru-RU";
  utterance.rate = events.rate ?? 0.85;
  if (voice) {
    utterance.voice = voice;
  }
  utterance.addEventListener("start", () => events.onStart?.());
  utterance.addEventListener("end", () => events.onDone?.());
  utterance.addEventListener("error", () => events.onDone?.());
  synth.speak(utterance);
}

export function stopSpeaking() {
  if (speechSupported()) {
    window.speechSynthesis.cancel();
  }
}
