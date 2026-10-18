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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { cn, PressableFeedback, Skeleton } from "heroui-native";
import {
  Bookmark,
  BookmarkCheck,
  ChevronRight,
  Flag,
  Pause,
  Play,
  Plus,
} from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { LoadNotice } from "@/components/load-notice";
import { SpeakButton, useSpeak } from "@/components/speak-button";
import { STAGE_LABELS } from "@/components/stage-dot";
import { StageGlyph } from "@/components/stage-glyph";
import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/icon-button";
import { ListGroup, ListRow } from "@/components/ui/list";
import { Screen } from "@/components/ui/screen";
import { labelText } from "@/components/word-labels";
import { analytics } from "@/lib/analytics";
import { orpc } from "@/utils/orpc";

type Word = NonNullable<WordDetail>;

interface WordLink {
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

const openWord = (slug: string) =>
  router.push({ params: { slug }, pathname: "/words/[slug]" });

function Label({ children }: { children: React.ReactNode }) {
  return (
    <Text
      accessibilityRole="header"
      className="text-muted-foreground font-sans-semibold text-[13px]"
    >
      {children}
    </Text>
  );
}

/** Save or unsave, as a bookmark in the bar. */
function SaveButton({ wordId }: { wordId: number }) {
  const queryClient = useQueryClient();
  const { data } = useQuery(
    orpc.study.word.queryOptions({ input: { wordId } })
  );
  const save = useMutation(
    orpc.words.save.mutationOptions({
      onSuccess: (_, input) => {
        analytics.track("word_saved", { saved: input.saved });
        return queryClient.invalidateQueries();
      },
    })
  );
  if (!data) {
    return null;
  }
  const saved = save.isPending ? !data.saved : data.saved;
  return (
    <IconButton
      accessibilityState={{ selected: saved }}
      colorClassName={saved ? "accent-primary" : "accent-foreground"}
      icon={saved ? BookmarkCheck : Bookmark}
      isDisabled={save.isPending}
      label={saved ? "Saved" : "Save word"}
      onPress={() => save.mutate({ saved: !data.saved, wordId })}
      size={17}
    />
  );
}

/** "Listen" at the usual pace, "Slowly" at about half. */
function Listen({ audio, lemma }: { audio: string | null; lemma: string }) {
  const { speak, speaking } = useSpeak(lemma, audio);
  const [slow, setSlow] = useState(false);
  const play = async (rate: number) => {
    setSlow(rate < 0.85);
    await speak(rate);
  };
  return (
    <View className="flex-row gap-2">
      <PressableFeedback
        accessibilityLabel={speaking && !slow ? "Stop" : "Listen"}
        accessibilityRole="button"
        // Tinted, so "Study this word" stays the screen's one filled button.
        className="bg-primary/12 h-9 flex-row items-center gap-1.5 rounded-full pr-3.5 pl-2.5"
        onPress={() => play(0.85)}
      >
        <Icon
          colorClassName="accent-primary"
          icon={speaking && !slow ? Pause : Play}
          size={15}
        />
        <Text className="text-primary font-sans-semibold text-[15px]">
          Listen
        </Text>
      </PressableFeedback>
      <PressableFeedback
        accessibilityLabel={speaking && slow ? "Stop" : "Listen slowly"}
        accessibilityRole="button"
        className={cn(
          "h-9 items-center justify-center rounded-full px-3.5",
          speaking && slow ? "bg-primary/14" : "bg-foreground/7"
        )}
        onPress={() => play(0.45)}
      >
        <Text className="text-foreground font-sans-medium text-[15px]">
          Slowly
        </Text>
      </PressableFeedback>
    </View>
  );
}

type WordState = NonNullable<ReturnType<typeof useWordState>["data"]>;

function useWordState(wordId: number) {
  return useQuery(orpc.study.word.queryOptions({ input: { wordId } }));
}

function QuietAction({
  disabled,
  label,
  onPress,
}: {
  disabled: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className="min-h-11 justify-center active:opacity-60"
      disabled={disabled}
      onPress={onPress}
    >
      <Text className="text-muted-foreground font-sans-medium text-[15px]">
        {label}
      </Text>
    </Pressable>
  );
}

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
    <View className="bg-card gap-3 rounded-[16px] px-4 py-3.5">
      <Text className="text-foreground font-sans text-[15px] leading-[21px]">
        {pausedLine(paused.reason)}
      </Text>
      <BigButton
        isDisabled={resume.isPending}
        label="Resume"
        onPress={() => resume.mutate({ wordId })}
        variant="secondary"
      />
    </View>
  );
}

/** Pause, "I know this" or skip today, under the stage line. */
function PauseActions({ data, wordId }: { data: WordState; wordId: number }) {
  const queryClient = useQueryClient();
  const pause = useMutation(
    orpc.study.pause.mutationOptions({
      onSuccess: (_, input) => {
        analytics.track("word_paused", { reason: input.reason });
        return queryClient.invalidateQueries({ queryKey: orpc.study.key() });
      },
    })
  );
  const act = (reason: PauseReason) => pause.mutate({ reason, wordId });
  return (
    <View className="gap-1">
      {data.leech ? (
        <Text className="text-muted-foreground font-sans text-[15px] leading-[22px]">
          {leechLine(data.lapses)}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap gap-x-5">
        {data.stage === "new" ? (
          <QuietAction
            disabled={pause.isPending}
            label="I already know this"
            onPress={() => act("known")}
          />
        ) : (
          <>
            <QuietAction
              disabled={pause.isPending}
              label="Pause this word"
              onPress={() => act("paused")}
            />
            <QuietAction
              disabled={pause.isPending}
              label="Skip today"
              onPress={() => act("today")}
            />
          </>
        )}
      </View>
    </View>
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
      <View className="gap-2">
        <BigButton
          isDisabled={busy}
          label="In your next round · Remove"
          onPress={() => unqueue.mutate({ wordId })}
          variant="light-primary"
        />
      </View>
    ) : (
      <BigButton
        icon={Plus}
        isDisabled={busy}
        label="Study this word"
        onPress={() => queue.mutate({ wordId })}
      />
    );
  }
  const back = backLine(data.due);
  const { stage } = data;
  return (
    <Pressable
      accessibilityHint="Shows every word at this stage"
      accessibilityRole="link"
      className="bg-card flex-row items-center gap-2.5 rounded-[16px] px-4 py-3.5 active:opacity-70"
      onPress={() =>
        router.push({ params: { stage }, pathname: "/stage/[stage]" })
      }
    >
      <StageGlyph stage={stage} />
      <Text className="text-foreground font-sans-semibold text-[15px]">
        {STAGE_LABELS[stage]}
      </Text>
      {back ? (
        <Text className="text-muted-foreground flex-1 font-sans text-[15px]">
          · {back}
        </Text>
      ) : (
        <View className="flex-1" />
      )}
      <Icon
        colorClassName="accent-muted-foreground"
        icon={ChevronRight}
        size={16}
      />
    </Pressable>
  );
}

/** Where the word stands, and what the learner can do about it. */
function Progress({ wordId }: { wordId: number }) {
  const { data } = useWordState(wordId);
  if (!data) {
    return <Skeleton className="h-[52px] w-full rounded-[16px]" />;
  }
  if (data.paused) {
    return <Paused paused={data.paused} wordId={wordId} />;
  }
  return (
    <View className="gap-2">
      <StageLine data={data} wordId={wordId} />
      <PauseActions data={data} wordId={wordId} />
    </View>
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
    <View className="flex-row gap-3">
      {number === null ? null : (
        <Text className="text-muted-foreground/70 w-3 font-sans text-[17px] leading-[24px]">
          {number}
        </Text>
      )}
      <View className="flex-1 gap-0.5">
        <Text className="text-foreground font-sans text-[17px] leading-[24px]">
          {sense.short ?? sense.gloss}
          {sense.labels.length > 0 ? (
            <Text className="text-muted-foreground">
              {" "}
              ({sense.labels.join(", ")})
            </Text>
          ) : null}
        </Text>
        {sense.short ? (
          <Text className="text-muted-foreground font-sans text-[15px] leading-[22px]">
            {sense.gloss}
          </Text>
        ) : null}
      </View>
    </View>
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
    <View className="gap-2.5">
      <Label>{meanings.length === 1 ? "Meaning" : "Meanings"}</Label>
      <View className="gap-2">
        {listed.map((sense) =>
          isGrammarHeading(sense.gloss) ? (
            // "[with prepositional]": the case the next meanings take.
            <Text
              className="text-muted-foreground pt-1 font-sans text-[14px] leading-[20px]"
              key={sense.id}
            >
              {sense.gloss.slice(1, -1)}
            </Text>
          ) : (
            <Meaning
              key={sense.id}
              number={numbered ? (numbers.get(sense.id) ?? null) : null}
              sense={sense}
            />
          )
        )}
      </View>
      {rare.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          className="self-start active:opacity-60"
          hitSlop={10}
          onPress={() => setOpen((value) => !value)}
        >
          <Text className="text-primary font-sans-medium text-[15px]">
            {open
              ? "Fewer meanings"
              : `${rare.length} rarer ${rare.length === 1 ? "meaning" : "meanings"}`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type Enrichment = NonNullable<Word["enrichment"]>;

function Badge({
  children,
  tone = "muted",
}: {
  children: string;
  tone?: "primary" | "muted" | "danger";
}) {
  return (
    <View
      className={cn(
        "rounded-full px-2.5 py-0.5",
        tone === "primary" && "bg-primary/12",
        tone === "muted" && "bg-foreground/7",
        tone === "danger" && "bg-danger/12"
      )}
    >
      <Text
        className={cn(
          "font-sans-semibold text-[13px] leading-[20px]",
          tone === "primary" && "text-primary",
          tone === "muted" && "text-muted-foreground",
          tone === "danger" && "text-danger"
        )}
      >
        {children}
      </Text>
    </View>
  );
}

/** Level, register and "like English" beside the headword's grammar. */
function Badges({ enrichment }: { enrichment: Word["enrichment"] }) {
  if (!enrichment) {
    return null;
  }
  const register = registerLabel(enrichment.register);
  return (
    <View className="flex-row flex-wrap gap-1.5 pt-1.5">
      {enrichment.cefr ? <Badge tone="primary">{enrichment.cefr}</Badge> : null}
      {register ? (
        <Badge
          tone={isStrongRegister(enrichment.register) ? "danger" : "muted"}
        >
          {register}
        </Badge>
      ) : null}
      {enrichment.cognate ? <Badge>like English</Badge> : null}
    </View>
  );
}

/** "Not 'magazine'": an English look-alike that means something else. */
function FalseFriend({ note }: { note: string | null }) {
  if (!note) {
    return null;
  }
  return (
    <View className="border-stress/50 gap-1 border-l-[3px] py-0.5 pl-4">
      <Label>False friend</Label>
      <Text className="text-foreground font-sans text-[17px] leading-[24px]">
        {note}
      </Text>
    </View>
  );
}

/** The cases and prepositions the word takes. */
function Government({ patterns }: { patterns: Enrichment["government"] }) {
  if (patterns.length === 0) {
    return null;
  }
  return (
    <View className="gap-2.5">
      <Label>How it combines</Label>
      <View className="gap-1.5">
        {patterns.map((pattern) => (
          <Stressed
            className="font-headword text-[18px] leading-[27px]"
            key={pattern}
            text={pattern}
          />
        ))}
      </View>
    </View>
  );
}

/** Set phrases built on the word, Russian first. */
function Collocations({ phrases }: { phrases: Enrichment["collocations"] }) {
  if (phrases.length === 0) {
    return null;
  }
  return (
    <View className="gap-2.5">
      <Label>Common phrases</Label>
      <View>
        {phrases.map((phrase, index) => (
          <View
            className={cn(
              "gap-0.5 py-2",
              index > 0 && "border-foreground/8 border-t",
              index === 0 && "pt-0"
            )}
            key={phrase.ru}
          >
            <Stressed
              className="font-headword text-[18px] leading-[27px]"
              text={phrase.ru}
            />
            <Text className="text-muted-foreground font-sans text-[15px] leading-[22px]">
              {phrase.en}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A short note on how the word is used, from the AI pipeline (M9). */
function Usage({ note }: { note: string | null }) {
  if (!note) {
    return null;
  }
  return (
    <View className="gap-2.5">
      <Label>Usage</Label>
      <Text className="text-foreground font-sans text-[17px] leading-[24px]">
        {note}
      </Text>
    </View>
  );
}

/** A related word as a small tile: the headword, then its gloss. */
function WordChip({ word }: { word: WordLink }) {
  return (
    <Pressable
      accessibilityRole="link"
      className="bg-card flex-row items-baseline gap-1.5 rounded-[12px] px-3 py-2 active:opacity-70"
      onPress={() => openWord(word.slug)}
    >
      <Stressed
        className="font-headword text-[18px] leading-[26px]"
        text={word.lemma}
      />
      {word.gloss ? (
        <Text
          className="text-muted-foreground max-w-[180px] font-sans text-[14px]"
          numberOfLines={1}
        >
          {word.gloss}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Words learners mix this one up with, each with how they differ. */
function Confusables({ items }: { items: Enrichment["confusables"] }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <View className="gap-2.5">
      <Label>Don’t mix up</Label>
      <View className="gap-3">
        {items.map((item) => (
          <View className="items-start gap-1.5" key={item.word.id}>
            <WordChip word={item.word} />
            <Text className="text-muted-foreground font-sans text-[15px] leading-[22px]">
              {item.note}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Chips({
  title,
  words,
}: {
  title: React.ReactNode;
  words: WordLink[];
}) {
  if (words.length === 0) {
    return null;
  }
  return (
    <View className="gap-2.5">
      <Label>{title}</Label>
      <View className="flex-row flex-wrap gap-2">
        {words.map((word) => (
          <WordChip key={word.id} word={word} />
        ))}
      </View>
    </View>
  );
}

function Examples({ examples }: { examples: Word["examples"] }) {
  if (examples.length === 0) {
    return null;
  }
  return (
    <View className="gap-2.5">
      <Label>{examples.length === 1 ? "Example" : "Examples"}</Label>
      {examples.map((example) => (
        <View
          className="bg-foreground/5 flex-row items-start gap-2 rounded-[16px] py-3 pr-1.5 pl-4"
          key={example.id}
        >
          <View className="flex-1 gap-0.5">
            <Stressed
              className="font-headword text-[18px] leading-[27px]"
              text={example.ru}
            />
            <Text className="text-muted-foreground font-sans text-[14px] leading-[20px]">
              {example.en}
            </Text>
          </View>
          <SpeakButton audio={example.audio} size={36} text={example.ru} />
        </View>
      ))}
    </View>
  );
}

function FormsRows({ limit, table }: { table: FormsTable; limit: number }) {
  return (
    <View>
      {table.columns.length > 0 ? (
        <View className="flex-row pb-1.5">
          <View className="flex-[1.1]" />
          {table.columns.map((column) => (
            <Text
              className="text-muted-foreground font-sans-medium flex-[1.4] text-[13px]"
              key={column}
            >
              {column}
            </Text>
          ))}
        </View>
      ) : null}
      {table.rows.slice(0, limit).map((row) => (
        <View
          className="border-foreground/8 flex-row items-baseline border-b py-2"
          key={row.label}
        >
          <Text className="text-muted-foreground flex-[1.1] font-sans text-[14px]">
            {row.label}
          </Text>
          {row.cells.map((cell, index) => (
            <View className="flex-[1.4]" key={index}>
              {cell ? (
                <Stressed
                  className={cn(
                    "font-headword text-[18px] leading-[27px]",
                    index > 0 && "opacity-70"
                  )}
                  text={cell}
                />
              ) : (
                <Text className="text-muted-foreground font-sans">–</Text>
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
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
  const [first] = tables;
  const more = tables.length > 1 || (first?.rows.length ?? 0) > FORMS_PREVIEW;
  const shown = all ? tables : tables.slice(0, 1);
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between">
        <Label>Forms</Label>
        {more ? (
          <Pressable
            accessibilityRole="button"
            className="active:opacity-60"
            hitSlop={10}
            onPress={() => setAll((open) => !open)}
          >
            <Text className="text-primary font-sans-medium text-[15px]">
              {all ? "Fewer" : `All ${count}`}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {shown.map((table) => (
        <View className="gap-1" key={table.title}>
          {all && tables.length > 1 ? (
            <Text className="text-foreground font-sans-semibold pt-3 text-[15px]">
              {table.title}
            </Text>
          ) : null}
          <FormsRows
            limit={all ? table.rows.length : FORMS_PREVIEW}
            table={table}
          />
        </View>
      ))}
    </View>
  );
}

/** Other spellings the root takes, when it has any besides itself. */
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

function Roots({ roots }: { roots: Word["roots"] }) {
  return roots.map((wordRoot) =>
    wordRoot.family.length > 0 ? (
      <Chips
        key={wordRoot.id}
        title={
          <>
            Same root{"  "}
            <Text className="text-stress font-headword text-[15px]">
              {wordRoot.root}
            </Text>
            {alternantsOf(wordRoot)}
          </>
        }
        words={wordRoot.family}
      />
    ) : null
  );
}

function WordSkeleton() {
  return (
    <Screen back>
      <Skeleton className="h-[84px] w-48 rounded-[12px]" />
      <Skeleton className="h-[52px] w-full rounded-[16px]" />
      <Skeleton className="h-32 w-full rounded-[16px]" />
    </Screen>
  );
}

/** Word detail (product spec §7.5, deck redesign). */
export default function WordScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const query = useQuery(orpc.words.get.queryOptions({ input: { slug } }));

  if (
    cannotLoad(query) &&
    (query.error as { code?: string } | null)?.code !== "NOT_FOUND"
  ) {
    return (
      <Screen back title="">
        <LoadNotice query={query} />
      </Screen>
    );
  }

  if (query.isPending) {
    return <WordSkeleton />;
  }

  const word = query.data;
  if (!word) {
    return (
      <Screen back title="Not found">
        <Text className="text-muted-foreground font-sans text-[17px] leading-[24px]">
          We couldn’t find that word. It may have been renamed.
        </Text>
      </Screen>
    );
  }

  const meta = [word.translit, word.ipa, labelText(word)]
    .filter(Boolean)
    .join(" · ");

  return (
    <Screen actions={<SaveButton wordId={word.id} />} back className="gap-6">
      <View className="gap-1">
        <View className="flex-row items-center gap-4">
          <Stressed
            accessibilityRole="header"
            className="font-headword text-[60px] leading-[84px] tracking-[-0.9px]"
            text={word.lemma}
          />
          {word.enrichment?.emoji ? (
            <Text
              accessibilityElementsHidden
              className="text-[44px] leading-[52px]"
              importantForAccessibility="no"
            >
              {word.enrichment.emoji}
            </Text>
          ) : null}
        </View>
        <Text className="text-muted-foreground font-sans text-[16px] leading-[22px]">
          {meta}
        </Text>
        <Badges enrichment={word.enrichment} />
        <View className="pt-3">
          <Listen audio={word.audio} lemma={word.lemma} />
        </View>
      </View>

      <Progress wordId={word.id} />
      <Meanings senses={word.senses} />
      <FalseFriend note={word.enrichment?.falseFriend ?? null} />
      <Usage note={word.usageNote} />
      <Government patterns={word.enrichment?.government ?? []} />
      <Chips title="Aspect partner" words={word.aspectPartners} />
      <Collocations phrases={word.enrichment?.collocations ?? []} />
      <Examples examples={word.examples} />
      <Confusables items={word.enrichment?.confusables ?? []} />
      <Forms word={word} />
      <Roots roots={word.roots} />
      <Chips title="Related" words={word.related} />
      <ListGroup>
        <ListRow
          chevron
          label="Report a problem"
          leading={
            <Icon
              colorClassName="accent-muted-foreground"
              icon={Flag}
              size={18}
            />
          }
          onPress={() =>
            router.push({
              params: { lemma: word.lemma, wordId: String(word.id) },
              pathname: "/report",
            })
          }
        />
      </ListGroup>
    </Screen>
  );
}
