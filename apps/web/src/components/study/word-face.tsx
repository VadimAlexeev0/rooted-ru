import type { CardWord } from "@rooted-ru/client/api";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { Link } from "@tanstack/react-router";

import { SpeakButton } from "../speak-button";
import { labelText } from "../word-labels";

/** The headword in the display serif, the hero of every card. */
export function Headword({ word }: { word: CardWord }) {
  return (
    <div className="grid justify-items-center gap-1 pt-4 text-center sm:pt-8">
      <h2 className="font-headword text-[52px]/[1.4] font-medium sm:text-[60px]">
        <Stressed text={word.lemma} />
      </h2>
      <p className="text-muted-foreground text-[17px]">
        {word.translit} · {labelText(word)}
      </p>
    </div>
  );
}

/** Meaning, one example and the root chip, shown on Intro and after Show. */
export function WordMeaning({ word }: { word: CardWord }) {
  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 grid gap-4 duration-200">
      <hr className="border-border" />
      <div className="grid gap-1">
        {/* The emoji sits with the meaning, never the headword: on a review
            it would give the answer away before the card is turned. */}
        <p
          className={
            (word.senses[0]?.length ?? 0) > 40
              ? "text-[19px]/[26px] font-semibold"
              : "text-2xl/[30px] font-semibold"
          }
        >
          {word.emoji ? (
            <span aria-hidden className="mr-2">
              {word.emoji}
            </span>
          ) : null}
          {word.senses[0]}
        </p>
        {word.senses.length > 1 ? (
          <p className="text-muted-foreground text-[15px]">
            {word.senses.slice(1).join("; ")}
          </p>
        ) : null}
      </div>
      {word.example ? (
        <figure className="bg-foreground/5 grid gap-1 rounded-2xl px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <blockquote className="font-headword text-[17px]/[26px]">
              <Stressed text={word.example.ru} />
            </blockquote>
            {/* Only recorded sentences: a device voice reading a whole
                sentence is too rough to learn from. */}
            {word.example.audio ? (
              <SpeakButton
                audio={word.example.audio}
                className="-my-1 -mr-2 shrink-0"
                size={32}
                text={word.example.ru}
              />
            ) : null}
          </div>
          <figcaption className="text-muted-foreground text-[13px]/[18px]">
            {word.example.en}
          </figcaption>
        </figure>
      ) : null}
      {word.knownRelative ? (
        <p className="text-[15px]">
          <span className="text-stress font-medium">Same root as </span>
          <Link
            className="underline-offset-4 hover:underline"
            params={{ slug: word.knownRelative.slug }}
            to="/words/$slug"
          >
            <Stressed
              className="font-headword"
              text={word.knownRelative.lemma}
            />
          </Link>
          {word.knownRelative.gloss ? (
            <span className="text-muted-foreground">
              {" "}
              ({word.knownRelative.gloss})
            </span>
          ) : null}
          <span className="text-muted-foreground">, which you know.</span>
        </p>
      ) : null}
    </div>
  );
}
