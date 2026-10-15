import { cn } from "@rooted-ru/ui/lib/utils";
import { Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  canSpeakRussian,
  say,
  speechSupported,
  stopSpeaking,
} from "@/lib/speech";

/**
 * Speaking state for a word: `speak(rate)` plays it, or stops it if it is
 * already playing, and explains when the browser has no Russian voice.
 */
export function useSpeak(text: string) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => stopSpeaking(), []);
  const speak = async (rate?: number) => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    if (!(await canSpeakRussian())) {
      toast("No Russian voice in this browser", {
        description:
          "Add Russian in your system’s speech settings to hear words.",
      });
      return;
    }
    await say(text, {
      onDone: () => setSpeaking(false),
      onStart: () => setSpeaking(true),
      rate,
    });
  };
  return { speak, speaking, supported: speechSupported() };
}

/** A bare speaker glyph that plays the word; it breathes while speaking. */
export function SpeakButton({
  className,
  size = 40,
  text,
}: {
  text: string;
  size?: number;
  className?: string;
}) {
  const { speak, speaking, supported } = useSpeak(text);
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
