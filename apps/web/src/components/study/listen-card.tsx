import type { CardWord, StudyCard } from "@rooted-ru/client/api";
import type { Graded } from "@rooted-ru/client/study/state";
import { Button } from "@rooted-ru/ui/components/button";
import { cn } from "@rooted-ru/ui/lib/utils";
import { Volume2 } from "lucide-react";
import { useEffect, useState } from "react";

import { canSpeakRussian } from "@/lib/speech";

import { useSpeak } from "../speak-button";
import { ChoiceList } from "./choice-list";
import { Headword } from "./word-face";

/**
 * A Listen card (spec §4.2): the word is only heard, then its meaning is
 * picked. Without a Russian voice it falls back to reading the word.
 */
export function ListenCard({
  busy,
  feedback,
  onAdvance,
  onPick,
  options,
  word,
}: {
  word: CardWord;
  options: NonNullable<StudyCard["options"]>;
  busy: boolean;
  feedback: { choice: number | null; result: Graded } | null;
  onPick: (choice: number) => void;
  onAdvance: () => void;
}) {
  const { speak, speaking } = useSpeak(word.lemma, word.audio);
  const [voice, setVoice] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const check = async () => {
      // A recorded clip needs no device voice.
      const ok = word.audio !== null || (await canSpeakRussian());
      if (live) {
        setVoice(ok);
      }
    };
    void check();
    return () => {
      live = false;
    };
  }, [word.audio]);
  const heard = feedback !== null || voice === false;
  return (
    <>
      {heard ? (
        <Headword word={word} />
      ) : (
        <div className="grid justify-items-center gap-3 pt-6 sm:pt-10">
          <button
            aria-label={speaking ? "Playing" : "Play the word"}
            className={cn(
              "bg-primary text-primary-foreground focus-visible:ring-ring/50 grid size-28 place-items-center rounded-full shadow-[0_10px_28px_rgba(31,90,66,0.28)] transition-transform outline-none hover:scale-[1.03] focus-visible:ring-4 active:scale-95",
              speaking && "animate-pulse"
            )}
            onClick={() => speak()}
            type="button"
          >
            <Volume2 aria-hidden className="size-11" strokeWidth={1.75} />
          </button>
          <button
            className="text-muted-foreground hover:text-foreground text-[15px] font-medium underline-offset-4 hover:underline"
            onClick={() => speak(0.5)}
            type="button"
          >
            Slower
          </button>
        </div>
      )}
      <div className="mt-auto grid gap-3">
        <p className="text-muted-foreground text-center text-[15px]">
          {voice === false && !feedback
            ? "No Russian voice in this browser, so read it instead."
            : null}
          {feedback?.result.correct === false
            ? "Not quite. It’ll come round again in a moment."
            : null}
          {voice !== false && !feedback ? "What did you hear?" : null}
        </p>
        <ChoiceList
          correctOption={feedback?.result.correctOption ?? null}
          disabled={busy}
          onPick={onPick}
          options={options}
          picked={feedback?.choice ?? null}
        />
        {feedback ? (
          <Button
            className="w-full"
            onClick={onAdvance}
            size="lg"
            variant="ghost"
          >
            Continue
          </Button>
        ) : null}
      </div>
    </>
  );
}
