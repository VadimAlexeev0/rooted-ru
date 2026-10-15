import type { WordDetail } from "@rooted-ru/client/api";
import { formsTables } from "@rooted-ru/client/words/forms";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocalSearchParams } from "expo-router";
import { PressableFeedback, Skeleton } from "heroui-native";
import { Bookmark, BookmarkCheck, Plus } from "lucide-react-native";
import { Text, View } from "react-native";
import { useCSSVariable } from "uniwind";

import { Container } from "@/components/container";
import { StageDot } from "@/components/stage-dot";
import { Stressed } from "@/components/stressed";
import { BigButton } from "@/components/ui/big-button";
import { SectionLabel } from "@/components/ui/screen-title";
import { WordLabels } from "@/components/word-labels";
import { analytics } from "@/lib/analytics";
import { orpc } from "@/utils/orpc";

const DUE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});

function dueLine(due: Date | null) {
  if (!due) {
    return null;
  }
  const days = Math.round((due.getTime() - Date.now()) / 86_400_000);
  if (days <= 0) {
    return "Due now";
  }
  if (days === 1) {
    return "Next review tomorrow";
  }
  return `Next review ${DUE.format(due)}`;
}

function Heading({ children }: { children: string }) {
  return <SectionLabel>{children}</SectionLabel>;
}

/** Save or unsave, as a bookmark beside the headword. */
function SaveButton({ wordId }: { wordId: number }) {
  const queryClient = useQueryClient();
  const [primary, foreground] = useCSSVariable(["--accent", "--foreground"]);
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
  const Icon = saved ? BookmarkCheck : Bookmark;
  return (
    <PressableFeedback
      accessibilityLabel={saved ? "Saved" : "Save word"}
      accessibilityRole="button"
      accessibilityState={{ selected: saved }}
      className="size-11 items-center justify-center rounded-full"
      hitSlop={6}
      isDisabled={save.isPending}
      onPress={() => save.mutate({ saved: !data.saved, wordId })}
    >
      <Icon
        color={String(saved ? primary : foreground)}
        fill={saved ? String(primary) : "transparent"}
        size={22}
        strokeWidth={1.75}
      />
    </PressableFeedback>
  );
}

/** Stage line plus "Study this word" (product spec §7.5). */
function Progress({ wordId }: { wordId: number }) {
  const queryClient = useQueryClient();
  const { data } = useQuery(
    orpc.study.word.queryOptions({ input: { wordId } })
  );
  const onSuccess = () =>
    queryClient.invalidateQueries({ queryKey: orpc.study.key() });
  const queue = useMutation(orpc.study.queue.mutationOptions({ onSuccess }));
  const unqueue = useMutation(
    orpc.study.unqueue.mutationOptions({ onSuccess })
  );
  if (!data) {
    return <Skeleton className="h-14 w-full rounded-[16px]" />;
  }
  const busy = queue.isPending || unqueue.isPending;
  const due = data.stage === "new" ? "Not studied yet" : dueLine(data.due);
  return (
    <View className="gap-3">
      <View className="bg-card border-border min-h-14 flex-row items-center gap-3 rounded-[16px] border px-4 py-3">
        <StageDot stage={data.stage} />
        {due ? (
          <Text className="text-muted-foreground flex-1 text-right font-sans text-sm">
            {due}
          </Text>
        ) : null}
      </View>
      {data.stage === "new" && data.queued ? (
        <BigButton
          isDisabled={busy}
          label="Queued · Remove"
          onPress={() => unqueue.mutate({ wordId })}
          variant="outline"
        />
      ) : null}
      {data.stage === "new" && !data.queued ? (
        <BigButton
          icon={Plus}
          isDisabled={busy}
          label="Study this word"
          onPress={() => queue.mutate({ wordId })}
        />
      ) : null}
    </View>
  );
}

function WordChip({
  word,
}: {
  word: { slug: string; lemma: string; gloss: string | null };
}) {
  return (
    <Link
      className="bg-card border-border rounded-full border px-3.5 py-2"
      href={{ params: { slug: word.slug }, pathname: "/words/[slug]" }}
    >
      <Text>
        <Stressed
          className="font-headword text-base leading-[24px]"
          text={word.lemma}
        />
        {word.gloss ? (
          <Text className="text-muted-foreground font-sans text-sm">
            {" "}
            {word.gloss}
          </Text>
        ) : null}
      </Text>
    </Link>
  );
}

function Chips({
  title,
  words,
}: {
  title: string;
  words: { id: number; slug: string; lemma: string; gloss: string | null }[];
}) {
  if (words.length === 0) {
    return null;
  }
  return (
    <View className="gap-2">
      <Heading>{title}</Heading>
      <View className="flex-row flex-wrap gap-2">
        {words.map((word) => (
          <WordChip key={word.id} word={word} />
        ))}
      </View>
    </View>
  );
}

function Forms({ word }: { word: WordDetail & object }) {
  const tables = formsTables(word.pos, word.forms);
  if (tables.length === 0) {
    return null;
  }
  return (
    <View className="gap-4">
      <Heading>Forms</Heading>
      {tables.map((table) => (
        <View
          className="bg-card border-border overflow-hidden rounded-[16px] border"
          key={table.title}
        >
          <Text className="text-muted-foreground font-sans-medium px-4 pt-3 text-xs">
            {table.title}
          </Text>
          {table.columns.length > 0 ? (
            <View className="flex-row px-4 py-2">
              <View className="flex-1" />
              {table.columns.map((column) => (
                <Text
                  className="text-muted-foreground font-sans-medium flex-[1.4] text-sm"
                  key={column}
                >
                  {column}
                </Text>
              ))}
            </View>
          ) : null}
          {table.rows.map((row) => (
            <View
              className="border-border flex-row border-t px-4 py-2"
              key={row.label}
            >
              <Text className="text-muted-foreground flex-1 font-sans text-sm">
                {row.label}
              </Text>
              {row.cells.map((cell, index) =>
                cell ? (
                  <Stressed
                    className="font-headword-regular flex-[1.4] text-base leading-[24px]"
                    key={index}
                    text={cell}
                  />
                ) : (
                  <Text
                    className="text-muted-foreground flex-[1.4] font-sans"
                    key={index}
                  >
                    —
                  </Text>
                )
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export default function WordScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const query = useQuery(orpc.words.get.queryOptions({ input: { slug } }));

  if (query.isPending) {
    return (
      <Container>
        <View className="gap-4 p-4">
          <Skeleton className="h-14 w-48 rounded-md" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-40 w-full rounded-lg" />
        </View>
      </Container>
    );
  }

  const word = query.data;
  if (!word) {
    return (
      <Container>
        <View className="flex-1 items-center justify-center gap-4 p-4">
          <Text className="text-foreground font-sans text-lg">
            We couldn’t find that word.
          </Text>
          <Link
            className="text-primary font-sans-medium"
            dismissTo
            href="/today"
          >
            Back to Today
          </Link>
        </View>
      </Container>
    );
  }

  return (
    <Container>
      <View className="gap-7 px-5 pt-2 pb-12">
        <View className="gap-2">
          <View className="flex-row items-start justify-between gap-3">
            <Stressed
              className="font-headword shrink text-[44px] leading-[66px]"
              text={word.lemma}
            />
            <SaveButton wordId={word.id} />
          </View>
          <Text className="text-muted-foreground font-sans text-sm">
            {word.translit}
            {word.ipa ? ` · ${word.ipa}` : null}
          </Text>
          <WordLabels
            aspect={word.aspect}
            gender={word.gender}
            pos={word.pos}
          />
        </View>

        <Progress wordId={word.id} />

        <View className="gap-2">
          <Heading>Meaning</Heading>
          <View className="bg-card border-border gap-3 rounded-[16px] border p-4">
            {word.senses.map((sense, index) => (
              <Text
                className="text-foreground font-sans text-base leading-[23px]"
                key={sense.id}
              >
                <Text className="text-muted-foreground font-sans-medium">
                  {index + 1}
                  {"  "}
                </Text>
                {sense.gloss}
                {sense.labels.length > 0 ? (
                  <Text className="text-muted-foreground font-sans text-sm">
                    {" "}
                    ({sense.labels.join(", ")})
                  </Text>
                ) : null}
              </Text>
            ))}
          </View>
        </View>

        <Chips title="Aspect partner" words={word.aspectPartners} />

        {word.examples.length > 0 ? (
          <View className="gap-3">
            <Heading>Examples</Heading>
            {word.examples.map((example) => (
              <View
                className="bg-card border-border gap-1 rounded-[16px] border px-4 py-3.5"
                key={example.id}
              >
                <Stressed
                  className="font-headword-regular text-[17px] leading-[26px]"
                  text={example.ru}
                />
                <Text className="text-muted-foreground font-sans text-[13px] leading-[18px]">
                  {example.en}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {word.roots.map((wordRoot) => (
          <View className="gap-3" key={wordRoot.id}>
            <Text
              accessibilityRole="header"
              className="font-sans-medium text-foreground text-sm"
            >
              Root{" "}
              <Text className="text-stress font-headword text-base leading-[24px]">
                {wordRoot.root}
              </Text>
              {wordRoot.alternants.length > 0 ? (
                <Text className="text-muted-foreground font-sans">
                  {" "}
                  ({wordRoot.alternants.join(", ")})
                </Text>
              ) : null}
            </Text>
            {wordRoot.family.length > 0 ? (
              <View className="flex-row flex-wrap gap-2">
                {wordRoot.family.map((member) => (
                  <WordChip key={member.id} word={member} />
                ))}
              </View>
            ) : null}
          </View>
        ))}

        <Forms word={word} />

        <Chips title="Related" words={word.related} />
      </View>
    </Container>
  );
}
