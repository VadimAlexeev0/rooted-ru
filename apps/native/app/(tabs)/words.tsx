import { premiumLocked } from "@rooted-ru/client/billing/gate";
import { cannotLoad } from "@rooted-ru/client/online";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Skeleton } from "heroui-native";
import { Lock, Search, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useCSSVariable } from "uniwind";

import { LoadNotice } from "@/components/load-notice";
import { Stressed } from "@/components/stressed";
import { Icon } from "@/components/ui/icon";
import { Screen } from "@/components/ui/screen";
import { Segmented } from "@/components/ui/segmented";
import { WordList } from "@/components/word-row";
import type { client } from "@/utils/orpc";
import { orpc } from "@/utils/orpc";

type Section = "saved" | "explore";

const SORTS = [
  { label: "Recent", value: "recent" },
  { label: "By stage", value: "stage" },
] as const;

const DEBOUNCE_MS = 250;

function useDebounced(value: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return debounced;
}

/** The tab's first job (product spec §7.6): one field for every alphabet. */
function SearchBox({
  onChange,
  value,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const muted = useCSSVariable("--muted");
  return (
    <View className="bg-foreground/7 h-11 flex-row items-center gap-2 rounded-[12px] pl-3">
      <Icon
        colorClassName="accent-muted-foreground"
        icon={Search}
        size={18}
        strokeWidth={2.2}
      />
      <TextInput
        accessibilityLabel="Search words"
        autoCapitalize="none"
        autoCorrect={false}
        className="text-foreground h-11 flex-1 font-sans text-[17px]"
        onChangeText={onChange}
        placeholder="Russian, English or privet"
        placeholderTextColor={String(muted)}
        returnKeyType="search"
        value={value}
      />
      {value ? (
        <Pressable
          accessibilityLabel="Clear search"
          accessibilityRole="button"
          className="size-11 items-center justify-center active:opacity-60"
          onPress={() => onChange("")}
        >
          <View className="bg-muted-foreground/60 size-[18px] items-center justify-center rounded-full">
            <Icon
              colorClassName="accent-background"
              icon={X}
              size={12}
              strokeWidth={3}
            />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

function Results({ term }: { term: string }) {
  const results = useQuery({
    ...orpc.words.search.queryOptions({ input: { query: term } }),
    placeholderData: keepPreviousData,
  });
  if (cannotLoad(results)) {
    return <LoadNotice compact query={results} />;
  }
  if (!results.data) {
    return <Skeleton className="h-40 w-full rounded-[16px]" />;
  }
  if (results.data.length === 0) {
    return (
      <Text className="text-muted-foreground px-1 font-sans text-[15px] leading-[21px]">
        Nothing found for “{term}”. Try the dictionary form, or English.
      </Text>
    );
  }
  return <WordList words={results.data} />;
}

function Saved() {
  const [sort, setSort] = useState<"recent" | "stage">("recent");
  const query = useQuery(orpc.words.saved.queryOptions({ input: { sort } }));
  const { data } = query;
  if (cannotLoad(query)) {
    return <LoadNotice query={query} />;
  }
  if (!data) {
    return <Skeleton className="h-40 w-full rounded-[16px]" />;
  }
  if (data.length === 0) {
    return (
      <View className="items-center gap-1 px-6 py-10">
        <Text className="text-foreground font-sans-semibold text-[17px]">
          Nothing saved yet
        </Text>
        <Text className="text-muted-foreground text-center font-sans text-[15px] leading-[21px]">
          Tap the bookmark on any word to keep it here.
        </Text>
      </View>
    );
  }
  return (
    <View className="gap-4">
      <Segmented label="Sort" onChange={setSort} options={SORTS} value={sort} />
      <WordList words={data} />
    </View>
  );
}

type SetSummary = Awaited<ReturnType<typeof client.collections.list>>[number];

/** A set as a tile: one of its words, its name, and how far in you are. */
function SetTile({ locked, set }: { locked: boolean; set: SetSummary }) {
  const share = set.wordCount > 0 ? set.started / set.wordCount : 0;
  return (
    <Pressable
      accessibilityHint={`${set.started} of ${set.wordCount} words started`}
      accessibilityLabel={locked ? `${set.title}, Premium` : set.title}
      accessibilityRole="link"
      className="bg-card h-[132px] justify-between rounded-[20px] p-4 active:opacity-75"
      onPress={() =>
        router.push({ params: { slug: set.slug }, pathname: "/sets/[slug]" })
      }
    >
      {set.headword ? (
        <Stressed
          className="font-headword text-[28px] leading-[40px]"
          numberOfLines={1}
          text={set.headword}
        />
      ) : (
        <View />
      )}
      <View className="gap-2">
        <View className="flex-row items-center justify-between gap-2">
          <Text
            className="text-foreground font-sans-semibold shrink text-[15px] leading-[19px]"
            numberOfLines={2}
          >
            {set.title}
          </Text>
          {locked ? (
            <Icon
              colorClassName="accent-muted-foreground"
              icon={Lock}
              size={14}
              strokeWidth={2}
            />
          ) : (
            <Text className="text-muted-foreground font-sans text-[15px]">
              {set.wordCount}
            </Text>
          )}
        </View>
        <View className="bg-foreground/8 h-1 overflow-hidden rounded-full">
          <View
            className="bg-stage-solid h-full rounded-full"
            style={{ width: `${Math.round(share * 100)}%` }}
          />
        </View>
      </View>
    </Pressable>
  );
}

function Explore() {
  const query = useQuery(orpc.collections.list.queryOptions());
  const { data: billing } = useQuery(orpc.billing.status.queryOptions());
  const locked = premiumLocked(billing);
  const { data } = query;
  if (cannotLoad(query)) {
    return <LoadNotice query={query} />;
  }
  if (!data) {
    return <Skeleton className="h-72 w-full rounded-[20px]" />;
  }
  if (data.length === 0) {
    return (
      <Text className="text-muted-foreground font-sans text-[15px]">
        No sets yet.
      </Text>
    );
  }
  return (
    <View className="gap-3">
      <View className="flex-row items-baseline justify-between gap-3 px-0.5">
        <Text
          accessibilityRole="header"
          className="text-foreground font-sans-semibold text-[20px]"
        >
          Sets
        </Text>
        <Text className="text-muted-foreground shrink font-sans text-[13px]">
          Add a set’s words to your rounds
        </Text>
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-3">
        {data.map((set) => (
          <View className="w-[48.5%]" key={set.id}>
            <SetTile locked={locked && !set.starter} set={set} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** Words (spec §7.6, deck redesign): search on top, then Saved or Explore. */
export default function Words() {
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<Section>("explore");
  const term = useDebounced(query.trim());
  const saved = useQuery(
    orpc.words.saved.queryOptions({ input: { sort: "recent" } })
  );
  const savedLabel =
    saved.data && saved.data.length > 0
      ? `Saved · ${saved.data.length}`
      : "Saved";

  return (
    <Screen className="gap-4 pt-4" inTabs title="Words">
      <SearchBox onChange={setQuery} value={query} />
      {term ? (
        <Results term={term} />
      ) : (
        <>
          <Segmented
            label="Words"
            onChange={setSection}
            options={[
              { label: savedLabel, value: "saved" },
              { label: "Explore", value: "explore" },
            ]}
            value={section}
          />
          <View className="pt-2">
            {section === "saved" ? <Saved /> : <Explore />}
          </View>
        </>
      )}
    </Screen>
  );
}
