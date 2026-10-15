import { ALPHABET } from "@rooted-ru/content";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { Link, createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { AppShell } from "@/components/app-shell";

export const Route = createFileRoute("/_auth/alphabet")({
  component: Alphabet,
  head: () => ({ meta: [{ title: "The alphabet · Rooted Russian" }] }),
  // `first` marks the onboarding path, which ends in a first round.
  validateSearch: z.object({ first: z.boolean().optional() }),
});

/** The alphabet primer (product spec §7.1.1): 33 letters in six lessons. */
function Alphabet() {
  const { first } = Route.useSearch();
  return (
    <AppShell>
      <article className="grid gap-10 pt-4">
        <header className="grid gap-2">
          <h1 className="font-headword text-[34px]/[40px] font-medium">
            The alphabet
          </h1>
          <p className="text-muted-foreground max-w-prose">
            Thirty-three letters, in the order that makes them easiest: the ones
            you know, the ones that trick you, then the new ones. The stressed
            vowel in each word is marked, as it is everywhere here.
          </p>
        </header>
        {ALPHABET.map((lesson, index) => (
          <section
            aria-labelledby={`lesson-${index}`}
            className="grid gap-4"
            key={lesson.title}
          >
            <div className="grid gap-1">
              <h2 className="text-lg font-semibold" id={`lesson-${index}`}>
                {index + 1}. {lesson.title}
              </h2>
              <p className="text-muted-foreground text-sm">{lesson.note}</p>
            </div>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {lesson.letters.map((letter) => (
                <li
                  className="bg-card grid gap-1 rounded-lg border p-4"
                  key={letter.lower}
                >
                  <span
                    className="font-headword text-[32px]/[36px] font-medium"
                    lang="ru"
                  >
                    {letter.upper} {letter.lower}
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {letter.sound}
                  </span>
                  <span className="text-sm">
                    <Stressed
                      className="font-headword text-base"
                      text={letter.example.ru}
                    />{" "}
                    <span className="text-muted-foreground">
                      {letter.example.en}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-sm">
              <span className="text-muted-foreground">Now read: </span>
              {lesson.words.map((word, i) => (
                <span key={word.ru}>
                  {i > 0 ? ", " : null}
                  <Stressed
                    className="font-headword text-base"
                    text={word.ru}
                  />{" "}
                  <span className="text-muted-foreground">({word.en})</span>
                </span>
              ))}
            </p>
          </section>
        ))}
        {first ? (
          <Button
            className="justify-self-start"
            nativeButton={false}
            render={<Link search={{ id: crypto.randomUUID() }} to="/study" />}
            size="xl"
          >
            Start my first round
          </Button>
        ) : null}
      </article>
    </AppShell>
  );
}
