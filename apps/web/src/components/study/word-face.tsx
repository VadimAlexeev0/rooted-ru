import type { CardWord } from "@rooted-ru/client/api";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { Link } from "@tanstack/react-router";

import { WordLabels } from "../word-labels";

/** The headword in the display serif, the hero of every card. */
export function Headword({ word }: { word: CardWord }) {
  return (
    <div className="grid justify-items-center gap-2 text-center">
      <h2 className="font-headword text-[44px]/[52px] font-medium sm:text-[56px]/[64px]">
        <Stressed text={word.lemma} />
      </h2>
      <p className="text-muted-foreground text-sm">{word.translit}</p>
      <WordLabels aspect={word.aspect} gender={word.gender} pos={word.pos} />
    </div>
  );
}

/** Meaning, one example and the root chip, shown on Intro and after Show. */
export function WordMeaning({ word }: { word: CardWord }) {
  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 grid gap-4 text-center duration-150">
      <ol className="grid gap-1">
        {word.senses.map((sense, index) => (
          <li
            className={index === 0 ? "text-lg" : "text-muted-foreground"}
            key={index}
          >
            {sense}
          </li>
        ))}
      </ol>
      {word.example ? (
        <figure className="bg-muted/60 mx-auto grid max-w-md gap-1 rounded-lg px-4 py-3">
          <blockquote className="font-headword text-[17px]/[26px]">
            <Stressed text={word.example.ru} />
          </blockquote>
          <figcaption className="text-muted-foreground text-[13px]/[18px]">
            {word.example.en}
          </figcaption>
        </figure>
      ) : null}
      {word.knownRelative ? (
        <p className="text-sm">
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
