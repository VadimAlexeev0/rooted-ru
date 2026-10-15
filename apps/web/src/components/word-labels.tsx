import { PART_OF_SPEECH_LABELS, SHORT_LABELS } from "@rooted-ru/content";
import type { PartOfSpeech } from "@rooted-ru/content";

/** "noun · fem" in small caps under a headword. */
export function WordLabels({
  aspect,
  gender,
  pos,
}: {
  aspect: string | null;
  gender: string | null;
  pos: string;
}) {
  const parts = [
    PART_OF_SPEECH_LABELS[pos as PartOfSpeech] ?? pos,
    gender ? SHORT_LABELS[gender as keyof typeof SHORT_LABELS] : null,
    aspect ? SHORT_LABELS[aspect as keyof typeof SHORT_LABELS] : null,
  ].filter(Boolean);
  return (
    <p className="text-muted-foreground text-[13px] font-medium tracking-wide lowercase [font-variant-caps:all-small-caps]">
      {parts.join(" · ")}
    </p>
  );
}
