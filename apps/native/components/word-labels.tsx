import { PART_OF_SPEECH_LABELS, SHORT_LABELS } from "@rooted-ru/content";
import type { PartOfSpeech } from "@rooted-ru/content";
import { Text } from "react-native";

interface Grammar {
  aspect: string | null;
  gender: string | null;
  pos: string;
}

/** "noun · fem" as plain text, for lines that join it to other details. */
export function labelText({ aspect, gender, pos }: Grammar): string {
  return [
    PART_OF_SPEECH_LABELS[pos as PartOfSpeech] ?? pos,
    gender ? SHORT_LABELS[gender as keyof typeof SHORT_LABELS] : null,
    aspect ? SHORT_LABELS[aspect as keyof typeof SHORT_LABELS] : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "noun · fem" under a headword. */
export function WordLabels({ aspect, gender, pos }: Grammar) {
  const parts = [
    PART_OF_SPEECH_LABELS[pos as PartOfSpeech] ?? pos,
    gender ? SHORT_LABELS[gender as keyof typeof SHORT_LABELS] : null,
    aspect ? SHORT_LABELS[aspect as keyof typeof SHORT_LABELS] : null,
  ].filter(Boolean);
  return (
    <Text className="text-muted-foreground font-sans-medium text-[13px] tracking-wide lowercase">
      {parts.join(" · ")}
    </Text>
  );
}
