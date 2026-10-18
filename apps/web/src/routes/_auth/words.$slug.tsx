import type { WordDetail } from "@rooted-ru/client/api";
import { cannotLoad } from "@rooted-ru/client/online";
import { leechLine, pausedLine } from "@rooted-ru/client/study/pause";
import type { PauseReason } from "@rooted-ru/client/study/pause";
import {
  isStrongRegister,
  registerLabel,
  splitMeanings,
} from "@rooted-ru/client/words/enrichment";
import { formsTables } from "@rooted-ru/client/words/forms";
import type { FormsTable } from "@rooted-ru/client/words/forms";
import { isGrammarHeading } from "@rooted-ru/content";
import { Button } from "@rooted-ru/ui/components/button";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  Bookmark,
  BookmarkCheck,
  ChevronRight,
  Flag,
  Pause,
  Play,
  Plus,
} from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { LoadNotice } from "@/components/load-notice";
import { PageHeader } from "@/components/page-header";
import { ReportDialog } from "@/components/report-dialog";
import { SpeakButton, useSpeak } from "@/components/speak-button";
import { STAGE_LABELS } from "@/components/stage-dot";
import { StageGlyph } from "@/components/stage-glyph";
import { labelText } from "@/components/word-labels";
import { analytics } from "@/lib/analytics";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/words/$slug")({
  component: WordRoute,
});

type Word = NonNullable<WordDetail>;

interface WordLinkData {
  id: number;
  slug: string;
  lemma: string;
  gloss: string | null;
}

const DUE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

/** Forms shown before "All N": enough to see the pattern. */
const FORMS_PREVIEW = 3;

function backLine(due: Date | null) {
  if (!due) {
    return null;
  }
  const days = Math.round((due.getTime() - Date.now()) / 86_400_000);
  if (days <= 0) {
    return "due now";
  }
  if (days === 1) {
    return "back tomorrow";
  }
  if (days <= 30) {
    return `back in about ${days} days`;
  }
  return `back ${DUE.format(due)}`;
}

function Label({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-muted-foreground text-[13px] font-semibold">
      {children}
    </h2>
  );
}

const ROUND_ICON =
  "bg-foreground/[0.07] hover:bg-foreground/10 focus-visible:ring-ring/50 grid size-9 place-items-center rounded-full outline-none focus-visible:ring-2 disabled:opacity-50";

/** Save or unsave, as a bookmark beside the back button. */
function SaveButton({ wordId }: { wordId: number }) {
  const queryClient = useQueryClient();
  const { data } = useQuery(
    orpc.study.word.queryOptions({ input: { wordId } })
  );
  const save = useMutation(
    orpc.words.save.mutationOptions({
      onSuccess: (_, input) => {
        analytics().track("word_saved", { saved: input.saved });
        return queryClient.invalidateQueries();
      },
    })
  );
  if (!data) {
    return null;
  }
  const saved = save.isPending ? !data.saved : data.saved;
  const Glyph = saved ? BookmarkCheck : Bookmark;
  return (
    <button
      aria-label="Save word"
      aria-pressed={saved}
      className={cn(ROUND_ICON, saved && "text-primary")}
      disabled={save.isPending}
      onClick={() => save.mutate({ saved: !data.saved, wordId })}
      type="button"
    >
      <Glyph aria-hidden className="size-[17px]" strokeWidth={2.25} />
    </button>
  );
}

/** "Listen" at the usual pace, "Slowly" at about half. */
function Listen({ audio, lemma }: { audio: string | null; lemma: string }) {
  const { speak, speaking, supported } = useSpeak(lemma, audio);
  const [slow, setSlow] = useState(false);
  if (!supported) {
    return null;
  }
  const play = async (rate: number) => {
    setSlow(rate < 0.85);
    await speak(rate);
  };
  return (
    <div className="flex gap-2 pt-3">
      {/* Tinted, so "Study this word" stays the page's one filled button. */}
      <Button
        className="bg-primary/12 text-primary hover:bg-primary/18 h-9 rounded-full pr-3.5 pl-2.5 text-[15px] font-semibold"
        onClick={() => play(0.85)}
      >
        {speaking && !slow ? (
          <Pause aria-hidden className="size-4" />
        ) : (
          <Play aria-hidden className="size-4" />
        )}
        Listen
      </Button>
      <Button
        className={cn(
          "h-9 rounded-full px-3.5 text-[15px]",
          speaking && slow && "bg-primary/14"
        )}
        onClick={() => play(0.45)}
        variant="secondary"
      >
        Slowly
      </Button>
    </div>
  );
}

type WordState = NonNullable<ReturnType<typeof useWordState>["data"]>;

function useWordState(wordId: number) {
  return useQuery(orpc.study.word.queryOptions({ input: { wordId } }));
}

const QUIET_ACTION =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-md text-[15px] font-medium outline-none focus-visible:ring-2 disabled:opacity-50";

/** A paused word says so, with the one way back. */
function Paused({
  paused,
  wordId,
}: {
  paused: NonNullable<WordState["paused"]>;
  wordId: number;
}) {
  const queryClient = useQueryClient();
  const resume = useMutation(
    orpc.study.unpause.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.study.key() }),
    })
  );
  return (
    <div className="bg-card flex items-center gap-3 rounded-2xl px-4 py-3.5">
      <p className="flex-1 text-[15px]">{pausedLine(paused.reason)}</p>
      <Button
        className="h-9 rounded-full px-4 text-[15px] font-semibold"
        disabled={resume.isPending}
        onClick={() => resume.mutate({ wordId })}
        variant="secondary"
      >
        Resume
      </Button>
    </div>
  );
}

/** Pause, "I know this" or skip today, under the stage line. */
function PauseActions({ data, wordId }: { data: WordState; wordId: number }) {
  const queryClient = useQueryClient();
  const pause = useMutation(
    orpc.study.pause.mutationOptions({
      onSuccess: (_, input) => {
        analytics().track("word_paused", { reason: input.reason });
        return queryClient.invalidateQueries({ queryKey: orpc.study.key() });
      },
    })
  );
  const act = (reason: PauseReason) => pause.mutate({ reason, wordId });
  return (
    <div className="grid gap-2">
      {data.leech ? (
        <p className="text-muted-foreground text-[15px]/[22px]">
          {leechLine(data.lapses)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {data.stage === "new" ? (
          <button
            className={QUIET_ACTION}
            disabled={pause.isPending}
            onClick={() => act("known")}
            type="button"
          >
            I already know this
          </button>
        ) : (
          <>
            <button
              className={QUIET_ACTION}
              disabled={pause.isPending}
              onClick={() => act("paused")}
              type="button"
            >
              Pause this word
            </button>
            <button
              className={QUIET_ACTION}
              disabled={pause.isPending}
              onClick={() => act("today")}
              type="button"
            >
              Skip today
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** The stage line, or "Study this word" until it's studied. */
function StageLine({ data, wordId }: { data: WordState; wordId: number }) {
  const queryClient = useQueryClient();
  const onSuccess = () =>
    queryClient.invalidateQueries({ queryKey: orpc.study.key() });
  const queue = useMutation(orpc.study.queue.mutationOptions({ onSuccess }));
  const unqueue = useMutation(
    orpc.study.unqueue.mutationOptions({ onSuccess })
  );
  const busy = queue.isPending || unqueue.isPending;
  if (data.stage === "new") {
    return data.queued ? (
      <Button
        className="bg-primary/12 text-primary hover:bg-primary/18 h-14 rounded-2xl text-[17px] font-semibold"
        disabled={busy}
        onClick={() => unqueue.mutate({ wordId })}
      >
        In your next round · Remove
      </Button>
    ) : (
      <Button
        className="h-14 rounded-2xl text-[17px] font-semibold"
        disabled={busy}
        onClick={() => queue.mutate({ wordId })}
      >
        <Plus aria-hidden className="size-5" />
        Study this word
      </Button>
    );
  }
  const back = backLine(data.due);
  return (
    <Link
      className="bg-card hover:bg-card/70 focus-visible:ring-ring/50 flex items-center gap-2.5 rounded-2xl px-4 py-3.5 outline-none focus-visible:ring-2"
      params={{ stage: data.stage }}
      to="/progress/$stage"
    >
      <StageGlyph stage={data.stage} />
      <span className="text-[15px] font-semibold">
        {STAGE_LABELS[data.stage]}
      </span>
      <span className="text-muted-foreground flex-1 text-[15px]">
        {back ? `· ${back}` : null}
      </span>
      <ChevronRight
        aria-hidden
        className="text-muted-foreground size-4"
        strokeWidth={2}
      />
    </Link>
  );
}

/** Where the word stands, and "Study this word" until it's studied. */
function Progress({ wordId }: { wordId: number }) {
  const { data } = useWordState(wordId);
  if (!data) {
    return <Skeleton className="h-[52px] w-full rounded-2xl" />;
  }
  if (data.paused) {
    return <Paused paused={data.paused} wordId={wordId} />;
  }
  return (
    <div className="grid gap-3">
      <StageLine data={data} wordId={wordId} />
      <PauseActions data={data} wordId={wordId} />
    </div>
  );
}

function Meaning({
  number,
  sense,
}: {
  number: number | null;
  sense: Word["senses"][number];
}) {
  return (
    <li className="flex gap-3">
      {number === null ? null : (
        <span className="text-muted-foreground/70 w-3 tabular-nums">
          {number}
        </span>
      )}
      <span className="grid flex-1 gap-0.5">
        <span>
          {sense.short ?? sense.gloss}
          {sense.labels.length > 0 ? (
            <span className="text-muted-foreground">
              {" "}
              ({sense.labels.join(", ")})
            </span>
          ) : null}
        </span>
        {sense.short ? (
          <span className="text-muted-foreground text-[15px]/[22px]">
            {sense.gloss}
          </span>
        ) : null}
      </span>
    </li>
  );
}

/** Most useful meanings first; rare ones wait behind "More meanings". */
function Meanings({ senses }: { senses: Word["senses"] }) {
  const [open, setOpen] = useState(false);
  const { rare, shown } = splitMeanings(senses);
  const listed = open ? [...shown, ...rare] : shown;
  const meanings = [...shown, ...rare].filter(
    (sense) => !isGrammarHeading(sense.gloss)
  );
  const numbered = meanings.length > 1;
  const numbers = new Map(
    meanings.map((sense, index) => [sense.id, index + 1])
  );
  return (
    <section className="grid gap-2.5">
      <Label>{meanings.length === 1 ? "Meaning" : "Meanings"}</Label>
      <ol className="grid gap-2 text-[17px]/6">
        {listed.map((sense) =>
          isGrammarHeading(sense.gloss) ? (
            // "[with prepositional]": the case the next meanings take.
            <li
              className="text-muted-foreground pt-1 text-sm first:pt-0"
              key={sense.id}
            >
              {sense.gloss.slice(1, -1)}
            </li>
          ) : (
            <Meaning
              key={sense.id}
              number={numbered ? (numbers.get(sense.id) ?? null) : null}
              sense={sense}
            />
          )
        )}
      </ol>
      {rare.length > 0 ? (
        <button
          aria-expanded={open}
          className="text-primary justify-self-start text-[15px] font-medium hover:underline"
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          {open
            ? "Fewer meanings"
            : `${rare.length} rarer ${rare.length === 1 ? "meaning" : "meanings"}`}
        </button>
      ) : null}
    </section>
  );
}

type Enrichment = NonNullable<Word["enrichment"]>;

/** Level, register and "like English" beside the headword's grammar. */
function Badges({ enrichment }: { enrichment: Word["enrichment"] }) {
  if (!enrichment) {
    return null;
  }
  const register = registerLabel(enrichment.register);
  const badge =
    "rounded-full px-2.5 py-0.5 text-[13px] font-semibold leading-5";
  return (
    <div className="flex flex-wrap gap-1.5 pt-1.5">
      {enrichment.cefr ? (
        <span
          className={cn(badge, "bg-primary/12 text-primary")}
          title="CEFR level of its main meaning"
        >
          {enrichment.cefr}
        </span>
      ) : null}
      {register ? (
        <span
          className={cn(
            badge,
            isStrongRegister(enrichment.register)
              ? "bg-destructive/12 text-destructive"
              : "bg-foreground/[0.07] text-muted-foreground"
          )}
        >
          {register}
        </span>
      ) : null}
      {enrichment.cognate ? (
        <span
          className={cn(badge, "bg-foreground/[0.07] text-muted-foreground")}
        >
          like English
        </span>
      ) : null}
    </div>
  );
}

/** "Not 'magazine'": an English look-alike that means something else. */
function FalseFriend({ note }: { note: string | null }) {
  if (!note) {
    return null;
  }
  return (
    <section className="border-stress/50 grid gap-1 border-l-[3px] py-0.5 pl-4">
      <Label>False friend</Label>
      <p className="text-[17px]/6">{note}</p>
    </section>
  );
}

/** The cases and prepositions the word takes: "идти́ куда́ (в, на + accusative)". */
function Government({ patterns }: { patterns: Enrichment["government"] }) {
  if (patterns.length === 0) {
    return null;
  }
  return (
    <section className="grid gap-2.5">
      <Label>How it combines</Label>
      <ul className="grid gap-1.5">
        {patterns.map((pattern) => (
          <li key={pattern}>
            <Stressed className="font-headword text-lg/[27px]" text={pattern} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Set phrases built on the word, Russian first. */
function Collocations({ phrases }: { phrases: Enrichment["collocations"] }) {
  if (phrases.length === 0) {
    return null;
  }
  return (
    <section className="grid gap-2.5">
      <Label>Common phrases</Label>
      <ul className="divide-foreground/8 grid divide-y">
        {phrases.map((phrase) => (
          <li
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2 first:pt-0"
            key={phrase.ru}
          >
            <Stressed
              className="font-headword text-lg/[27px]"
              text={phrase.ru}
            />
            <span className="text-muted-foreground text-[15px]">
              {phrase.en}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Words learners mix this one up with, each with how they differ. */
function Confusables({ items }: { items: Enrichment["confusables"] }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <section className="grid gap-2.5">
      <Label>Don’t mix up</Label>
      <ul className="grid gap-3">
        {items.map((item) => (
          <li className="grid justify-items-start gap-1.5" key={item.word.id}>
            <WordChip word={item.word} />
            <p className="text-muted-foreground text-[15px]/[22px]">
              {item.note}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A short note on how the word is used, from the AI pipeline (M9). */
function Usage({ note }: { note: string | null }) {
  if (!note) {
    return null;
  }
  return (
    <section className="grid gap-2.5">
      <Label>Usage</Label>
      <p className="text-[17px]/6">{note}</p>
    </section>
  );
}

/** A related word as a small tile: the headword, then its gloss. */
function WordChip({ word }: { word: WordLinkData }) {
  return (
    <Link
      className="bg-card hover:bg-card/70 focus-visible:ring-ring/50 inline-flex items-baseline gap-1.5 rounded-xl px-3 py-2 outline-none focus-visible:ring-2"
      params={{ slug: word.slug }}
      to="/words/$slug"
    >
      <Stressed className="font-headword text-lg/[26px]" text={word.lemma} />
      {word.gloss ? (
        <span className="text-muted-foreground max-w-[180px] truncate text-sm">
          {word.gloss}
        </span>
      ) : null}
    </Link>
  );
}

function Chips({ title, words }: { title: ReactNode; words: WordLinkData[] }) {
  if (words.length === 0) {
    return null;
  }
  return (
    <section className="grid gap-2.5">
      <Label>{title}</Label>
      <div className="flex flex-wrap gap-2">
        {words.map((word) => (
          <WordChip key={word.id} word={word} />
        ))}
      </div>
    </section>
  );
}

function Examples({ examples }: { examples: Word["examples"] }) {
  if (examples.length === 0) {
    return null;
  }
  return (
    <section className="grid gap-2.5">
      <Label>{examples.length === 1 ? "Example" : "Examples"}</Label>
      <ul className="grid gap-2.5">
        {examples.map((example) => (
          <li
            className="bg-foreground/5 flex items-start gap-2 rounded-2xl py-3 pr-1.5 pl-4"
            key={example.id}
          >
            <span className="grid flex-1 gap-0.5">
              <Stressed
                className="font-headword text-lg/[27px]"
                text={example.ru}
              />
              <span className="text-muted-foreground text-sm/5">
                {example.en}
              </span>
            </span>
            <SpeakButton audio={example.audio} size={36} text={example.ru} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function FormsRows({ limit, table }: { table: FormsTable; limit: number }) {
  return (
    <table className="w-full border-collapse">
      {table.columns.length > 0 ? (
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Form</span>
            </th>
            {table.columns.map((column) => (
              <th
                className="text-muted-foreground pb-1.5 text-left text-[13px] font-medium"
                key={column}
                scope="col"
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
      ) : null}
      <tbody>
        {table.rows.slice(0, limit).map((row) => (
          <tr className="border-foreground/8 border-b" key={row.label}>
            <th
              className="text-muted-foreground w-[38%] py-2 text-left text-sm font-normal"
              scope="row"
            >
              {row.label}
            </th>
            {row.cells.map((cell, index) => (
              <td className="py-2" key={index}>
                {cell ? (
                  <Stressed
                    className={cn(
                      "font-headword text-lg/[27px]",
                      index > 0 && "opacity-70"
                    )}
                    text={cell}
                  />
                ) : (
                  <span className="text-muted-foreground">–</span>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Declension or conjugation: three rows, then all of it on request. */
function Forms({ word }: { word: Word }) {
  const [all, setAll] = useState(false);
  const tables = formsTables(word.pos, word.forms);
  if (tables.length === 0) {
    return null;
  }
  const count = tables
    .flatMap((table) => table.rows.flatMap((row) => row.cells))
    .filter(Boolean).length;
  const more =
    tables.length > 1 || (tables[0]?.rows.length ?? 0) > FORMS_PREVIEW;
  const shown = all ? tables : tables.slice(0, 1);
  return (
    <section className="grid gap-1.5">
      <div className="flex items-center justify-between">
        <Label>Forms</Label>
        {more ? (
          <button
            aria-expanded={all}
            className="text-primary text-[15px] font-medium hover:underline"
            onClick={() => setAll((open) => !open)}
            type="button"
          >
            {all ? "Fewer" : `All ${count}`}
          </button>
        ) : null}
      </div>
      {shown.map((table) => (
        <div className="grid gap-1" key={table.title}>
          {all && tables.length > 1 ? (
            <h3 className="pt-3 text-[15px] font-semibold">{table.title}</h3>
          ) : null}
          <FormsRows
            limit={all ? table.rows.length : FORMS_PREVIEW}
            table={table}
          />
        </div>
      ))}
    </section>
  );
}

/** Other spellings the root takes, when it has any besides itself. */
/** A quiet link at the foot of the page; opens the report dialog. */
function ReportProblem({ lemma, wordId }: { lemma: string; wordId: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t pt-4 pb-6">
      <button
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex items-center gap-2 rounded-md text-[15px] outline-none focus-visible:ring-2"
        onClick={() => setOpen(true)}
        type="button"
      >
        <Flag aria-hidden className="size-4" />
        Report a problem
      </button>
      {open ? (
        <ReportDialog
          lemma={lemma}
          onClose={() => setOpen(false)}
          wordId={wordId}
        />
      ) : null}
    </div>
  );
}

function alternantsOf({
  alternants,
  root,
}: {
  root: string;
  alternants: string[];
}) {
  const others = alternants.filter((each) => each !== root);
  return others.length > 0 ? ` (${others.join(", ")})` : null;
}

/** Word detail (product spec §7.5, deck redesign). */
function WordRoute() {
  const { slug } = Route.useParams();
  const query = useQuery(orpc.words.get.queryOptions({ input: { slug } }));

  if (
    cannotLoad(query) &&
    (query.error as { code?: string } | null)?.code !== "NOT_FOUND"
  ) {
    return (
      <AppShell>
        <PageHeader back />
        <LoadNotice query={query} />
      </AppShell>
    );
  }

  if (query.isPending) {
    return (
      <AppShell>
        <div className="grid gap-5">
          <PageHeader back />
          <Skeleton className="h-[84px] w-48 rounded-xl" />
          <Skeleton className="h-[52px] w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      </AppShell>
    );
  }

  const word = query.data;
  if (!word) {
    return (
      <AppShell>
        <div className="grid gap-4">
          <PageHeader back title="Not found" />
          <p className="text-muted-foreground text-[17px]">
            We couldn’t find that word. It may have been renamed.
          </p>
        </div>
      </AppShell>
    );
  }

  const meta = [word.translit, word.ipa, labelText(word)]
    .filter(Boolean)
    .join(" · ");

  return (
    <AppShell wide>
      <article className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-x-16">
        <div className="lg:col-span-2">
          <PageHeader actions={<SaveButton wordId={word.id} />} back />
        </div>
        {/* Desktops: the headword and its progress stay in view beside the detail. */}
        <div className="contents lg:sticky lg:top-24 lg:grid lg:gap-6">
          <header className="grid gap-1">
            <div className="flex items-center gap-4">
              <h1 className="font-headword text-[60px]/[84px] font-medium tracking-[-0.015em]">
                <Stressed text={word.lemma} />
              </h1>
              {word.enrichment?.emoji ? (
                <span aria-hidden className="text-[44px] leading-none">
                  {word.enrichment.emoji}
                </span>
              ) : null}
            </div>
            <p className="text-muted-foreground text-base">{meta}</p>
            <Badges enrichment={word.enrichment} />
            <Listen audio={word.audio} lemma={word.lemma} />
          </header>

          <Progress wordId={word.id} />
        </div>
        <div className="contents lg:grid lg:gap-6">
          <Meanings senses={word.senses} />
          <FalseFriend note={word.enrichment?.falseFriend ?? null} />
          <Usage note={word.usageNote} />
          <Government patterns={word.enrichment?.government ?? []} />
          <Chips title="Aspect partner" words={word.aspectPartners} />
          <Collocations phrases={word.enrichment?.collocations ?? []} />
          <Examples examples={word.examples} />
          <Confusables items={word.enrichment?.confusables ?? []} />
          <Forms word={word} />
          {word.roots.map((wordRoot) =>
            wordRoot.family.length > 0 ? (
              <Chips
                key={wordRoot.id}
                title={
                  <>
                    Same root{" "}
                    <span className="text-stress font-headword text-[15px]">
                      {wordRoot.root}
                    </span>
                    {alternantsOf(wordRoot)}
                  </>
                }
                words={wordRoot.family}
              />
            ) : null
          )}
          <Chips title="Related" words={word.related} />
          <ReportProblem lemma={word.lemma} wordId={word.id} />
        </div>
      </article>
    </AppShell>
  );
}
