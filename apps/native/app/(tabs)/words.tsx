import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import { PressableFeedback, SearchField, Skeleton } from "heroui-native";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { Container } from "@/components/container";
import { SetIcon } from "@/components/set-icon";
import { ScreenTitle, SectionLabel } from "@/components/ui/screen-title";
import { Segmented } from "@/components/ui/segmented";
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

/** Three ways in: Cyrillic, Latin letters and English. */
const SUGGESTIONS = ["дом", "privet", "to speak", "время", "khorosho"];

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
    <View className="gap-5">
      <SearchField onChange={setQuery} value={query}>
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input
            accessibilityLabel="Search words"
            autoCapitalize="none"
            autoCorrect={false}
            // Search is the tab's one job (product spec §7.6).
            autoFocus
            className="h-12 rounded-[14px] font-sans text-base"
            placeholder="Russian, privet or hello"
            returnKeyType="search"
          />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>
      {term && results.data?.length === 0 ? (
        <Text className="text-muted-foreground px-1 font-sans text-[15px]">
          Nothing found for “{term}”. Try the dictionary form, or English.
        </Text>
      ) : null}
      {term && results.data && results.data.length > 0 ? (
        <WordList words={results.data} />
      ) : null}
      {term ? null : (
        <View className="gap-3">
          <SectionLabel>Try</SectionLabel>
          <View className="flex-row flex-wrap gap-2">
            {SUGGESTIONS.map((suggestion) => (
              <PressableFeedback
                accessibilityRole="button"
                className="bg-card border-border h-10 justify-center rounded-full border px-4"
                key={suggestion}
                onPress={() => setQuery(suggestion)}
              >
                <Text className="text-foreground font-sans-medium text-[15px]">
                  {suggestion}
                </Text>
              </PressableFeedback>
            ))}
          </View>
          <Text className="text-muted-foreground px-1 font-sans text-[13px] leading-[19px]">
            Type in Cyrillic (stress marks and ё optional), in Latin letters
            like “privet”, or in English.
          </Text>
        </View>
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
      <View className="bg-card border-border items-center gap-1 rounded-[16px] border px-6 py-10">
        <Text className="font-sans-semibold text-foreground text-[17px]">
          Nothing saved yet
        </Text>
        <Text className="text-muted-foreground text-center font-sans text-[15px]">
          Tap Save on any word’s page to keep it here.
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

function SetCard({
  set,
}: {
  set: {
    slug: string;
    title: string;
    wordCount: number;
  };
}) {
  return (
    <Link
      asChild
      href={{ params: { slug: set.slug }, pathname: "/sets/[slug]" }}
    >
      <PressableFeedback className="bg-card border-border min-h-[128px] flex-1 justify-between gap-3 rounded-[16px] border p-4">
        <SetIcon slug={set.slug} />
        <View className="gap-0.5">
          <Text
            className="font-sans-semibold text-foreground text-[17px] leading-[22px]"
            numberOfLines={2}
          >
            {set.title}
          </Text>
          <Text className="text-muted-foreground font-sans text-[13px]">
            {set.wordCount} words
          </Text>
        </View>
      </PressableFeedback>
    </Link>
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
    <View className="flex-row flex-wrap gap-3">
      {data.map((set) => (
        <View className="w-[48%] grow" key={set.id}>
          <SetCard set={set} />
        </View>
      ))}
    </View>
  );
}

/** Words: search first, then saved words and Explore sets (spec §7.6). */
export default function Words() {
  const [section, setSection] = useState<Section>("search");
  return (
    <Container safeTop>
      <View className="gap-5 px-5 pb-10">
        <ScreenTitle title="Words" />
        <Segmented
          label="Section"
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
