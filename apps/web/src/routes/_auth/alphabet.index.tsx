import { ALPHABET } from "@rooted-ru/content";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Ear } from "lucide-react";
import { z } from "zod";

import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { SpeakButton } from "@/components/speak-button";
import { newRound } from "@/lib/round";

export const Route = createFileRoute("/_auth/alphabet/")({
  component: Alphabet,
  head: () => ({ meta: [{ title: "The alphabet · Rooted Russian" }] }),
  // `first` marks the onboarding path, which ends in a first round.
  validateSearch: z.object({ first: z.boolean().optional() }),
});

/** The alphabet primer (product spec §7.1.1): 33 letters in six lessons. */
function Alphabet() {
  const { first } = Route.useSearch();
  return (
    <AppShell wide>
      <article className="mx-auto grid max-w-xl gap-9 pt-2 pb-10 lg:mx-0 lg:max-w-5xl">
        <PageHeader back title="The alphabet" />
        <p className="text-muted-foreground -mt-4 text-[17px]/6 lg:max-w-xl">
          Thirty-three letters, in the order that makes them easiest: the ones
          you know, the ones that trick you, then the new ones.
        </p>
        {ALPHABET.map((lesson, index) => (
          <section
            aria-labelledby={`lesson-${index}`}
            className="grid gap-4"
            key={lesson.title}
          >
            <div className="grid gap-1">
              <h2
                className="text-xl/[26px] font-semibold"
                id={`lesson-${index}`}
              >
                {index + 1}. {lesson.title}
              </h2>
              <p className="text-muted-foreground text-[15px]/[21px]">
                {lesson.note}
              </p>
            </div>
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {lesson.letters.map((letter) => (
                <li
                  className="bg-card grid gap-1 rounded-2xl p-4 pb-3"
                  key={letter.lower}
                >
                  <span className="flex items-start justify-between">
                    <span
                      className="font-headword text-[32px]/[45px]"
                      lang="ru"
                    >
                      {letter.upper} {letter.lower}
                    </span>
                    <SpeakButton
                      className="-mt-1 -mr-2"
                      size={34}
                      text={letter.example.ru}
                    />
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {letter.sound}
                  </span>
                  <span className="text-sm">
                    <Stressed
                      className="font-headword text-[17px]/[25px]"
                      text={letter.example.ru}
                    />{" "}
                    <span className="text-muted-foreground">
                      {letter.example.en}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="bg-foreground/5 rounded-[14px] px-4 py-3 text-[15px]/6">
              <span className="text-muted-foreground">Now read: </span>
              {lesson.words.map((word, i) => (
                <span key={word.ru}>
                  {i > 0 ? ", " : null}
                  <Stressed
                    className="font-headword text-base/6"
                    text={word.ru}
                  />{" "}
                  <span className="text-muted-foreground">({word.en})</span>
                </span>
              ))}
            </p>
            <Button
              className="justify-self-start"
              nativeButton={false}
              render={
                <Link
                  params={{ lesson: String(index + 1) }}
                  search={first ? { first } : {}}
                  to="/alphabet/$lesson"
                />
              }
              variant="secondary"
            >
              <Ear /> Practise these letters
            </Button>
          </section>
        ))}
        {first ? (
          <Button
            className="h-14 rounded-2xl text-[17px] font-semibold lg:w-80 lg:justify-self-start"
            nativeButton={false}
            render={<Link search={{ id: newRound() }} to="/study" />}
          >
            Start my first round
          </Button>
        ) : null}
      </article>
    </AppShell>
  );
}
