import type {
  ChoiceQuestion,
  PracticeMode,
  QuizQuestion,
  StressQuestion,
} from "@rooted-ru/client/practice/modes";
import {
  answerText,
  isRight,
  newQuiz,
  quizMisses,
  quizReducer,
  quizScore,
} from "@rooted-ru/client/practice/quiz";
import type { RoundResult } from "@rooted-ru/client/practice/use-practice-round";
import { Button } from "@rooted-ru/ui/components/button";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { Check, X } from "lucide-react";
import { useEffect, useReducer, useRef, useEffectEvent } from "react";

import { Finished, ModeHeading, PracticeFrame } from "./practice-shell";

// The quiz modes (docs/practice-modes.md): one question at a time, a pick,
// the answer and why, then Continue.

const GAP = "___";

/** The gap: blank until answered, then the right answer. */
function Gap({ answer }: { answer: string | null }) {
  if (!answer) {
    return (
      <span
        aria-label="blank"
        className="border-foreground/40 mx-1 inline-block w-20 translate-y-1 border-b-2"
      />
    );
  }
  return (
    <span className="text-primary underline decoration-2 underline-offset-8">
      <Stressed text={answer} />
    </span>
  );
}

function Gapped({ answer, text }: { text: string; answer: string | null }) {
  const parts = text.split(GAP);
  return (
    <>
      {parts.map((part, index) => (
        <span key={index}>
          <Stressed text={part} />
          {index < parts.length - 1 ? <Gap answer={answer} /> : null}
        </span>
      ))}
    </>
  );
}

function ChoiceView({
  picked,
  pick,
  question,
}: {
  question: ChoiceQuestion;
  picked: number | null;
  pick: (index: number) => void;
}) {
  const answered = picked !== null;
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <p className="font-headword text-[28px]/[1.5] sm:text-[32px]/[1.5]">
          <Gapped
            answer={answered ? answerText(question) : null}
            text={question.ru}
          />
        </p>
        {question.en ? (
          <p className="text-muted-foreground text-[17px]">{question.en}</p>
        ) : null}
        {question.hint ? <p className="text-[15px]">{question.hint}</p> : null}
      </div>
      <div
        className={cn(
          "grid gap-3",
          question.options.length > 3 ? "sm:grid-cols-2" : "sm:grid-cols-3"
        )}
      >
        {question.options.map((option, index) => {
          const right = question.answers.includes(index);
          const chosen = picked === index;
          return (
            <button
              className={cn(
                "focus-visible:ring-ring relative flex min-h-16 items-center gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none",
                !answered &&
                  "bg-card hover:border-primary/40 border-transparent",
                answered && right && "border-primary bg-primary/10",
                answered && chosen && !right && "border-forgot bg-forgot/10",
                answered &&
                  !right &&
                  !chosen &&
                  "bg-card border-transparent opacity-50"
              )}
              data-option={index}
              disabled={answered}
              key={option}
              onClick={() => pick(index)}
              type="button"
            >
              <kbd className="text-muted-foreground hidden w-3 font-sans text-xs lg:block">
                {index + 1}
              </kbd>
              <Stressed
                className="font-headword min-w-0 flex-1 text-xl"
                text={option}
              />
              {answered && right ? (
                <Check className="text-primary size-5" />
              ) : null}
              {answered && chosen && !right ? (
                <X className="text-forgot size-5" />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StressView({
  picked,
  pick,
  question,
}: {
  question: StressQuestion;
  picked: number | null;
  pick: (index: number) => void;
}) {
  const answered = picked !== null;
  const letters = [...question.text];
  return (
    <div className="grid gap-4">
      <div
        aria-label={answered ? undefined : "Letters of the word"}
        className="font-headword flex flex-wrap justify-center py-6 text-[44px]/none sm:text-[56px]/none"
        lang="ru"
        role={answered ? undefined : "group"}
      >
        {letters.map((letter, index) => {
          const vowel = question.vowels.includes(index);
          const right = question.answers.includes(index);
          if (!vowel) {
            return (
              <span className="border-2 border-transparent py-2" key={index}>
                {letter}
              </span>
            );
          }
          return (
            <button
              aria-label={`${letter}, letter ${index + 1}`}
              className={cn(
                "focus-visible:ring-ring rounded-lg border-2 px-0.5 py-2 transition-colors focus-visible:ring-2 focus-visible:outline-none",
                !answered &&
                  "hover:bg-card hover:border-primary/40 decoration-primary/40 border-transparent underline decoration-2 underline-offset-[10px]",
                answered && right && "text-stress border-transparent",
                answered &&
                  picked === index &&
                  !right &&
                  "border-forgot text-forgot",
                answered && picked !== index && !right && "border-transparent"
              )}
              data-option={index}
              disabled={answered}
              key={index}
              onClick={() => pick(index)}
              type="button"
            >
              {letter}
              {answered && right ? "́" : ""}
            </button>
          );
        })}
      </div>
      <p className="text-muted-foreground text-center text-[17px]">
        {question.en}
      </p>
    </div>
  );
}

function Feedback({
  picked,
  question,
}: {
  question: QuizQuestion;
  picked: number;
}) {
  const right = isRight(question, picked);
  const explain = question.kind === "choice" ? question.explain : null;
  return (
    <div
      aria-live="polite"
      className={cn(
        "grid gap-1 rounded-2xl px-4 py-3",
        right ? "bg-primary/10" : "bg-forgot/10"
      )}
    >
      <p
        className={cn("font-semibold", right ? "text-primary" : "text-forgot")}
      >
        {right ? "Right." : "Not quite."}
        {right ? null : (
          <>
            {" "}
            <span className="text-foreground font-normal">It’s </span>
            <Stressed
              className="font-headword text-foreground"
              text={answerText(question)}
            />
          </>
        )}
      </p>
      {explain ? <p className="text-[15px]">{explain}</p> : null}
    </div>
  );
}

/** A missed question for the recap: the completed line, or the answer. */
function recapLine(question: QuizQuestion): string {
  const answer = answerText(question);
  return question.kind === "choice" && question.ru.includes(GAP)
    ? question.ru.replace(GAP, answer)
    : answer;
}

export function QuizGame({
  again,
  finish,
  mode,
  questions,
}: {
  mode: PracticeMode;
  questions: QuizQuestion[];
  again: () => void;
  finish: (results: RoundResult[], durationMs: number) => void;
}) {
  const [state, dispatch] = useReducer(quizReducer, questions, (initial) =>
    newQuiz(initial, Date.now())
  );
  const question = state.questions[state.index];
  const finished = state.finishedAt !== null;

  // Once per round: the results are final when it finishes.
  const onFinished = useEffectEvent(() =>
    finish(state.results, (state.finishedAt ?? 0) - state.startedAt)
  );
  useEffect(() => {
    if (finished) {
      onFinished();
    }
  }, [finished]);

  const continueRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (state.picked !== null) {
      continueRef.current?.focus();
    }
  }, [state.picked]);

  // Keys: 1–4 pick an option, Enter continues.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || !question) {
        return;
      }
      if (event.key === "Enter" && state.picked !== null) {
        event.preventDefault();
        dispatch({ at: Date.now(), type: "next" });
        return;
      }
      const index = Number(event.key) - 1;
      if (
        question.kind === "choice" &&
        index >= 0 &&
        index < question.options.length
      ) {
        dispatch({ at: Date.now(), index, type: "pick" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [question, state.picked]);

  const total = state.questions.length;
  if (finished || !question) {
    return (
      <PracticeFrame done={total} total={total}>
        <Finished
          again={again}
          line={`${quizScore(state)} of ${total} right.`}
          recap={quizMisses(state).map((miss, index) => ({
            en: miss.en,
            key: `${miss.wordId}-${index}`,
            ru: recapLine(miss),
            slug: miss.slug,
          }))}
          title={quizScore(state) === total ? "A clean sweep." : "Round done."}
        />
      </PracticeFrame>
    );
  }
  const pick = (index: number) =>
    dispatch({ at: Date.now(), index, type: "pick" });
  return (
    <PracticeFrame
      corner={`${state.index + 1} of ${total}`}
      done={state.index + (state.picked === null ? 0 : 1)}
      total={total}
    >
      <ModeHeading mode={mode} />
      <div
        className="grid flex-1 content-start gap-6 lg:flex-none"
        key={state.index}
      >
        {question.kind === "choice" ? (
          <ChoiceView picked={state.picked} pick={pick} question={question} />
        ) : (
          <StressView picked={state.picked} pick={pick} question={question} />
        )}
        {state.picked === null ? null : (
          <Feedback picked={state.picked} question={question} />
        )}
      </div>
      <Button
        className="sticky bottom-4"
        disabled={state.picked === null}
        onClick={() => dispatch({ at: Date.now(), type: "next" })}
        ref={continueRef}
        size="xl"
      >
        {state.index + 1 === total ? "Finish" : "Continue"}
      </Button>
    </PracticeFrame>
  );
}
