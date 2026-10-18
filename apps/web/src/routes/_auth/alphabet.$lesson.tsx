import { useAlphabetDrill } from "@rooted-ru/client/practice/use-alphabet-drill";
import type { DrillQuestion, HearQuestion } from "@rooted-ru/content";
import { ALPHABET } from "@rooted-ru/content";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowRight, Check, RotateCcw, Volume2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { z } from "zod";

import { useSpeak } from "@/components/speak-button";
import { ChoiceList } from "@/components/study/choice-list";
import { analytics } from "@/lib/analytics";
import { newRound } from "@/lib/round";
import { canSpeakRussian } from "@/lib/speech";
import { client } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/alphabet/$lesson")({
  component: Drill,
  head: ({ params }) => ({
    meta: [
      {
        title: `${ALPHABET[Number(params.lesson) - 1]?.title ?? "Alphabet"} · Rooted Russian`,
      },
    ],
  }),
  params: {
    parse: ({ lesson }) => {
      const index = Number(lesson) - 1;
      if (!(Number.isInteger(index) && ALPHABET[index])) {
        throw notFound();
      }
      return { lesson };
    },
    stringify: ({ lesson }) => ({ lesson }),
  },
  // `first`: the onboarding path, which ends in a first round.
  validateSearch: z.object({ first: z.boolean().optional() }),
});

/** Whether this browser can speak Russian; null while finding out. */
function useVoice() {
  const [voice, setVoice] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const check = async () => {
      const ok = await canSpeakRussian();
      if (live) {
        setVoice(ok);
      }
    };
    void check();
    return () => {
      live = false;
    };
  }, []);
  return voice;
}

function LetterTiles({
  onPick,
  picked,
  question,
}: {
  question: HearQuestion;
  picked: number | null;
  onPick: (index: number) => void;
}) {
  const answered = picked !== null;
  return (
    <ol className="grid grid-cols-2 gap-2.5">
      {question.options.map((option, index) => {
        const isRight = answered && index === question.answer;
        const isWrongPick =
          answered && index === picked && index !== question.answer;
        return (
          <li key={option}>
            <button
              aria-label={`${option}${isRight ? ", correct" : ""}${isWrongPick ? ", your pick" : ""}`}
              className={cn(
                "bg-card hover:bg-foreground/[0.04] focus-visible:ring-ring/50 relative grid h-24 w-full place-items-center rounded-2xl border-2 border-transparent transition-colors outline-none focus-visible:ring-2 disabled:cursor-default",
                isRight && "border-primary bg-primary/8",
                isWrongPick && "border-forgot bg-forgot/8",
                answered && !isRight && !isWrongPick && "opacity-50"
              )}
              disabled={answered}
              lang="ru"
              onClick={() => onPick(index)}
              type="button"
            >
              <span className="font-headword text-[38px]/none">{option}</span>
              <kbd className="text-muted-foreground absolute top-2 left-3 hidden font-sans text-xs sm:inline">
                {index + 1}
              </kbd>
              {isRight ? (
                <Check
                  aria-hidden
                  className="text-primary absolute top-2.5 right-3 size-5"
                />
              ) : null}
              {isWrongPick ? (
                <X
                  aria-hidden
                  className="text-forgot absolute top-2.5 right-3 size-5"
                />
              ) : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Hear the word, pick the letter in it. Without a voice, read it instead. */
function HearFace({
  onPick,
  picked,
  question,
  voice,
}: {
  question: HearQuestion;
  picked: number | null;
  voice: boolean | null;
  onPick: (index: number) => void;
}) {
  const { speak, speaking } = useSpeak(question.word.ru);
  const speakRef = useRef(speak);
  useLayoutEffect(() => {
    speakRef.current = speak;
  });
  // Plays the word once, as soon as a voice is known to exist. Each
  // question mounts its own face, so each new word plays.
  useEffect(() => {
    if (voice) {
      void speakRef.current();
    }
  }, [voice]);

  const answered = picked !== null;
  const showWord = answered || voice === false;
  return (
    <>
      <div className="grid min-h-44 content-center justify-items-center gap-3">
        {showWord ? (
          <div className="grid justify-items-center gap-1 text-center">
            <Stressed
              className="font-headword text-[52px]/[1.3]"
              text={question.word.ru}
            />
            {answered ? (
              <span className="text-muted-foreground text-lg">
                {question.word.en}
              </span>
            ) : null}
          </div>
        ) : null}
        {voice ? (
          <button
            aria-label={speaking ? "Playing" : "Play the word"}
            className={cn(
              "focus-visible:ring-ring/50 grid place-items-center rounded-full outline-none focus-visible:ring-4",
              showWord
                ? "text-primary size-11 hover:opacity-70"
                : "bg-primary text-primary-foreground size-28 shadow-[0_10px_28px_rgba(31,90,66,0.28)] transition-transform hover:scale-[1.03] active:scale-95",
              speaking && "animate-pulse"
            )}
            onClick={() => speak()}
            type="button"
          >
            <Volume2
              aria-hidden
              className={showWord ? "size-6" : "size-11"}
              strokeWidth={1.75}
            />
          </button>
        ) : null}
      </div>
      <div className="mt-auto grid gap-3 lg:mt-12">
        <p className="text-muted-foreground text-center text-[15px]">
          {voice === false
            ? "Which of these letters is in this word?"
            : "Which of these letters is in the word you hear?"}
        </p>
        <LetterTiles onPick={onPick} picked={picked} question={question} />
      </div>
    </>
  );
}

function ReadFace({
  onPick,
  picked,
  question,
}: {
  question: Extract<DrillQuestion, { kind: "read" }>;
  picked: number | null;
  onPick: (index: number) => void;
}) {
  return (
    <>
      <div className="grid min-h-44 content-center justify-items-center gap-2">
        <span className="text-muted-foreground text-sm font-semibold">
          Now read
        </span>
        <Stressed
          className="font-headword text-[52px]/[1.3]"
          text={question.word.ru}
        />
      </div>
      <div className="mt-auto grid gap-3 lg:mt-12">
        <p className="text-muted-foreground text-center text-[15px]">
          What does it mean?
        </p>
        <div className="bg-card rounded-[22px] p-2">
          <ChoiceList
            correctOption={picked === null ? null : question.answer}
            disabled={false}
            onPick={onPick}
            options={question.options.map((gloss) => ({ gloss }))}
            picked={picked}
          />
        </div>
      </div>
    </>
  );
}

function Finished({
  again,
  first,
  index,
  score,
  total,
}: {
  index: number;
  score: number;
  total: number;
  first: boolean;
  again: () => void;
}) {
  const next = ALPHABET[index + 1];
  const search = first ? { first } : {};
  let done = (
    <Button nativeButton={false} render={<Link to="/today" />} size="xl">
      All 33 letters. Back to Today
    </Button>
  );
  if (first) {
    done = (
      <Button
        nativeButton={false}
        render={<Link search={{ id: newRound() }} to="/study" />}
        size="xl"
      >
        All 33 letters. Start my first round
      </Button>
    );
  }
  return (
    <div className="grid flex-1 content-center gap-8 text-center">
      <div aria-live="polite" className="grid justify-items-center gap-3">
        <span className="bg-primary/12 text-primary grid size-16 place-items-center rounded-full">
          <Check className="size-7" />
        </span>
        <h1 className="font-headword text-[40px]/[1.3]">
          {ALPHABET[index]?.title} done.
        </h1>
        <p className="text-muted-foreground text-lg">
          {score} of {total} right.
          {score < total ? " Another go makes them stick." : null}
        </p>
      </div>
      <div className="grid gap-3">
        {next ? (
          <Button
            nativeButton={false}
            render={
              <Link
                params={{ lesson: String(index + 2) }}
                search={search}
                to="/alphabet/$lesson"
              />
            }
            size="xl"
          >
            Next: {next.title} <ArrowRight />
          </Button>
        ) : (
          done
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Button onClick={again} size="lg" variant="secondary">
            <RotateCcw /> Try again
          </Button>
          <Button
            nativeButton={false}
            render={<Link search={search} to="/alphabet" />}
            size="lg"
            variant="ghost"
          >
            All letters
          </Button>
        </div>
      </div>
    </div>
  );
}

/** One alphabet lesson's listen-and-pick drill (product spec §7.1.1). */
function Drill() {
  const index = Number(Route.useParams().lesson) - 1;
  const first = Route.useSearch().first === true;
  const voice = useVoice();
  const { advance, again, done, pick, question, score, state } =
    useAlphabetDrill({
      client,
      lesson: index,
      onFinished: (finished) =>
        analytics().track("alphabet_lesson_finished", {
          correct: finished.results.filter((r) => r.correct).length,
          lesson: index + 1,
          questions: finished.questions.length,
        }),
    });
  const { picked } = state;

  const keys = useRef({ advance, pick, picked, question });
  useLayoutEffect(() => {
    keys.current = { advance, pick, picked, question };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { current } = keys;
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const option = Number(event.key) - 1;
      if (
        current.question &&
        current.picked === null &&
        option >= 0 &&
        option < current.question.options.length
      ) {
        current.pick(option);
      } else if (event.key === "Enter" && current.picked !== null) {
        event.preventDefault();
        current.advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const right = question && picked !== null && picked === question.answer;
  return (
    <div className="mx-auto flex min-h-svh max-w-xl flex-col gap-6 px-4 pt-3 pb-6 sm:px-6">
      <div className="flex h-12 items-center gap-3">
        <Button
          aria-label="Close"
          nativeButton={false}
          render={<Link search={first ? { first } : {}} to="/alphabet" />}
          size="icon"
          variant="ghost"
        >
          <X />
        </Button>
        <div aria-hidden className="flex flex-1 gap-1">
          {state.questions.map((q, i) => (
            <span
              className={cn(
                "h-1.5 flex-1 rounded-full",
                i < state.index || (i === state.index && picked !== null)
                  ? "bg-primary"
                  : "bg-muted"
              )}
              key={`${q.kind}-${q.word.ru}`}
            />
          ))}
        </div>
        <span className="text-muted-foreground min-w-12 text-right text-sm tabular-nums">
          {done ? null : `${state.index + 1}/${state.questions.length}`}
        </span>
      </div>

      {done ? (
        <Finished
          again={again}
          first={first}
          index={index}
          score={score}
          total={state.questions.length}
        />
      ) : null}
      {question?.kind === "hear" ? (
        <HearFace
          key={`${state.index}-${question.word.ru}`}
          onPick={pick}
          picked={picked}
          question={question}
          voice={voice}
        />
      ) : null}
      {question?.kind === "read" ? (
        <ReadFace onPick={pick} picked={picked} question={question} />
      ) : null}
      {question && picked !== null ? (
        <div className="grid gap-2">
          <p
            aria-live="polite"
            className={cn(
              "text-center text-[15px] font-medium",
              right ? "text-primary" : "text-forgot"
            )}
          >
            {right ? "Right." : `It’s ${question.options[question.answer]}.`}
          </p>
          <Button autoFocus onClick={advance} size="xl">
            Continue
          </Button>
        </div>
      ) : null}
    </div>
  );
}
