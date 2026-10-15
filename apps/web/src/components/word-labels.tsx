import { PART_OF_SPEECH_LABELS, SHORT_LABELS } from "@rooted-ru/content";
import type { PartOfSpeech } from "@rooted-ru/content";

interface Grammar {
  aspect: string | null;
  gender: string | null;
  pos: string;
}

/** "noun · fem", as plain text for a line under a headword. */
export function labelText({ aspect, gender, pos }: Grammar): string {
  return [
    PART_OF_SPEECH_LABELS[pos as PartOfSpeech] ?? pos,
    gender ? SHORT_LABELS[gender as keyof typeof SHORT_LABELS] : null,
    aspect ? SHORT_LABELS[aspect as keyof typeof SHORT_LABELS] : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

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
