import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import { Input, Skeleton } from "heroui-native";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Container } from "@/components/container";
import { OptionGroup } from "@/components/option-group";
import { WordList } from "@/components/word-row";
import { orpc } from "@/utils/orpc";

type Section = "search" | "saved" | "explore";

const SECTIONS = [
  { label: "Search", value: "search" },
  { label: "Saved", value: "saved" },
  { label: "Explore", value: "explore" },
] as const;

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

function SearchSection() {
  const [query, setQuery] = useState("");
  const term = useDebounced(query.trim());
  const results = useQuery({
    ...orpc.words.search.queryOptions({ input: { query: term } }),
    enabled: term.length > 0,
    placeholderData: keepPreviousData,
  });
  return (
    <View className="gap-4">
      <Input
        accessibilityLabel="Search words"
        autoCapitalize="none"
        autoCorrect={false}
        // Search is the tab's one job (product spec §7.6).
        autoFocus
        clearButtonMode="while-editing"
        onChangeText={setQuery}
        placeholder="Russian, privet or hello"
        returnKeyType="search"
        value={query}
      />
      {term && results.data?.length === 0 ? (
        <Text className="text-muted-foreground font-sans text-base">
          Nothing found for “{term}”. Try the dictionary form, or English.
        </Text>
      ) : null}
      {term && results.data && results.data.length > 0 ? (
        <WordList words={results.data} />
      ) : null}
      {term ? null : (
        <Text className="text-muted-foreground font-sans text-sm">
          Type in Cyrillic (stress marks and ё optional), in Latin letters like
          “privet”, or in English.
        </Text>
      )}
    </View>
  );
}

function SavedSection() {
  const [sort, setSort] = useState<"recent" | "stage">("recent");
  const { data } = useQuery(orpc.words.saved.queryOptions({ input: { sort } }));
  if (!data) {
    return <Skeleton className="h-40 w-full rounded-lg" />;
  }
  if (data.length === 0) {
    return (
      <Text className="text-muted-foreground font-sans text-base">
        Nothing saved yet. Save a word from its page to keep it here.
      </Text>
    );
  }
  return (
    <View className="gap-4">
      <OptionGroup
        layout="segmented"
        legend="Sort"
        onChange={setSort}
        options={SORTS}
        value={sort}
      />
      <WordList words={data} />
    </View>
  );
}

function ExploreSection() {
  const { data } = useQuery(orpc.collections.list.queryOptions());
  if (!data) {
    return <Skeleton className="h-40 w-full rounded-lg" />;
  }
  if (data.length === 0) {
    return (
      <Text className="text-muted-foreground font-sans">No sets yet.</Text>
    );
  }
  return (
    <View className="gap-3">
      {data.map((set) => (
        <Link
          asChild
          href={{ params: { slug: set.slug }, pathname: "/sets/[slug]" }}
          key={set.id}
        >
          <Pressable className="bg-card border-border gap-1 rounded-lg border p-5 active:opacity-70">
            <Text className="text-muted-foreground font-sans-medium text-xs tracking-wide uppercase">
              {set.kind === "situation" ? "Situation" : "Theme"}
            </Text>
            <Text className="font-sans-semibold text-foreground text-lg">
              {set.title}
            </Text>
            {set.description ? (
              <Text className="text-muted-foreground font-sans text-sm">
                {set.description}
              </Text>
            ) : null}
            <Text className="text-muted-foreground mt-2 font-sans text-sm">
              {set.wordCount} words
            </Text>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

/** Words: search first, then saved words and Explore sets (spec §7.6). */
export default function Words() {
  const [section, setSection] = useState<Section>("search");
  return (
    <Container className="pt-14">
      <View className="gap-5 px-4 pb-10">
        <Text
          accessibilityRole="header"
          className="font-sans-semibold text-foreground text-[22px] leading-7"
        >
          Words
        </Text>
        <OptionGroup
          layout="segmented"
          legend="Section"
          onChange={setSection}
          options={SECTIONS}
          value={section}
        />
        {section === "search" ? <SearchSection /> : null}
        {section === "saved" ? <SavedSection /> : null}
        {section === "explore" ? <ExploreSection /> : null}
      </View>
    </Container>
  );
}
