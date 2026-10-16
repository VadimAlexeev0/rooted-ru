import { cn } from "@rooted-ru/ui/lib/utils";
import { Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  canSpeakRussian,
  playClip,
  say,
  speechSupported,
  stopSpeaking,
} from "@/lib/speech";

/**
 * Speaking state for a word: `speak(rate)` plays it, or stops it if it is
 * already playing. A recorded clip (`audio`, plan M9) plays when there is
 * one; otherwise the browser's voice reads `text`, with a note when it has
 * no Russian voice.
 */
export function useSpeak(text: string, audio?: string | null) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => stopSpeaking(), []);
  const speak = async (rate?: number) => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const events = {
      onDone: () => setSpeaking(false),
      onStart: () => setSpeaking(true),
      rate,
    };
    if (audio && (await playClip(audio, events))) {
      return;
    }
    if (!(await canSpeakRussian())) {
      toast("No Russian voice in this browser", {
        description:
          "Add Russian in your system’s speech settings to hear words.",
      });
      return;
    }
    await say(text, events);
  };
  return { speak, speaking, supported: Boolean(audio) || speechSupported() };
}

/** A bare speaker glyph that plays the word; it breathes while speaking. */
export function SpeakButton({
  audio,
  className,
  size = 40,
  text,
}: {
  text: string;
  /** A recorded clip's key, played instead of the browser's voice. */
  audio?: string | null;
  size?: number;
  className?: string;
}) {
  const { speak, speaking, supported } = useSpeak(text, audio);
  if (!supported) {
    return null;
  }
  return (
    <button
      aria-label={speaking ? "Stop" : "Play pronunciation"}
      className={cn(
        "text-primary focus-visible:ring-ring/50 inline-flex items-center justify-center rounded-full transition-opacity outline-none hover:opacity-70 focus-visible:ring-2",
        speaking && "animate-pulse",
        className
      )}
      onClick={(event) => {
        event.stopPropagation();
        speak();
      }}
      style={{ height: size, width: size }}
      type="button"
    >
      <Volume2
        aria-hidden
        strokeWidth={1.75}
        style={{ height: size * 0.6, width: size * 0.6 }}
      />
    </button>
  );
}
