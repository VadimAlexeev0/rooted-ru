import { Input } from "@rooted-ru/ui/components/input";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";

import { AppShell } from "@/components/app-shell";
import { OptionGroup } from "@/components/option-group";
import { WordRow } from "@/components/word-row";
import { orpc } from "@/utils/orpc";

const TABS = ["search", "saved", "explore"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_auth/words/")({
  component: Words,
  head: () => ({ meta: [{ title: "Words · Rooted Russian" }] }),
  validateSearch: z.object({
    q: z.string().max(100).optional(),
    tab: z.enum(TABS).optional(),
  }),
});

const DEBOUNCE_MS = 250;

function useDebounced(value: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return debounced;
}

function SearchPanel({ initial }: { initial: string }) {
  const navigate = useNavigate({ from: "/words/" });
  const [query, setQuery] = useState(initial);
  const term = useDebounced(query.trim());
  useEffect(() => {
    void navigate({
      replace: true,
      search: (prev) => ({ ...prev, q: term || undefined }),
    });
  }, [term, navigate]);
  const results = useQuery({
    ...orpc.words.search.queryOptions({ input: { query: term } }),
    enabled: term.length > 0,
    placeholderData: keepPreviousData,
  });
  return (
    <div className="grid gap-4">
      <div className="relative">
        <Search
          aria-hidden
          className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <Input
          aria-label="Search words"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- search is the tab's one job (§7.6)
          autoFocus
          className="h-12 pl-9 text-base"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Russian, privet or hello"
          type="search"
          value={query}
        />
      </div>
      {term && results.data && results.data.length === 0 ? (
        <p className="text-muted-foreground">
          Nothing found for “{term}”. Try the dictionary form, or English.
        </p>
      ) : null}
      {term && results.data && results.data.length > 0 ? (
        <ul aria-label="Results" className="bg-card divide-y rounded-lg border">
          {results.data.map((word) => (
            <WordRow key={word.id} word={word} />
          ))}
        </ul>
      ) : null}
      {term ? null : (
        <p className="text-muted-foreground text-sm">
          Type in Cyrillic (stress marks and ё optional), in Latin letters like
          “privet”, or in English.
        </p>
      )}
    </div>
  );
}

const SORTS = [
  { label: "Recent", value: "recent" },
  { label: "By stage", value: "stage" },
] as const;

function SavedPanel() {
  const [sort, setSort] = useState<"recent" | "stage">("recent");
  const { data } = useQuery(orpc.words.saved.queryOptions({ input: { sort } }));
  if (!data) {
    return <Skeleton className="h-40 w-full" />;
  }
  if (data.length === 0) {
    return (
      <p className="text-muted-foreground">
        Nothing saved yet. Save a word from its page to keep it here.
      </p>
    );
  }
  return (
    <div className="grid gap-4">
      <OptionGroup
        layout="segmented"
        legend="Sort"
        onChange={setSort}
        options={SORTS}
        value={sort}
      />
      <ul
        aria-label="Saved words"
        className="bg-card divide-y rounded-lg border"
      >
        {data.map((word) => (
          <WordRow key={word.id} word={word} />
        ))}
      </ul>
    </div>
  );
}

function ExplorePanel() {
  const { data } = useQuery(orpc.collections.list.queryOptions());
  if (!data) {
    return <Skeleton className="h-40 w-full" />;
  }
  if (data.length === 0) {
    return <p className="text-muted-foreground">No sets yet.</p>;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {data.map((set) => (
        <li key={set.id}>
          <Link
            className="bg-card hover:bg-muted focus-visible:ring-ring/50 grid h-full gap-1 rounded-lg border p-5 outline-none focus-visible:ring-2"
            params={{ slug: set.slug }}
            to="/sets/$slug"
          >
            <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              {set.kind === "situation" ? "Situation" : "Theme"}
            </span>
            <span className="text-lg font-semibold">{set.title}</span>
            {set.description ? (
              <span className="text-muted-foreground text-sm">
                {set.description}
              </span>
            ) : null}
            <span className="text-muted-foreground mt-2 text-sm">
              {set.wordCount} words
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const TAB_LABELS: Record<Tab, string> = {
  explore: "Explore",
  saved: "Saved",
  search: "Search",
};

/** Words: search first, then saved words and Explore sets (spec §7.6). */
function Words() {
  const { q, tab = "search" } = Route.useSearch();
  return (
    <AppShell>
      <div className="grid gap-6 pt-4">
        <h1 className="text-[22px]/7 font-semibold">Words</h1>
        <nav aria-label="Words sections">
          <ul className="flex gap-1 border-b">
            {TABS.map((item) => (
              <li key={item}>
                <Link
                  aria-current={item === tab ? "page" : undefined}
                  className="text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground -mb-px inline-block border-b-2 border-transparent px-3 py-2 text-sm font-medium"
                  search={{ tab: item === "search" ? undefined : item }}
                  to="/words"
                >
                  {TAB_LABELS[item]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {tab === "search" ? <SearchPanel initial={q ?? ""} /> : null}
        {tab === "saved" ? <SavedPanel /> : null}
        {tab === "explore" ? <ExplorePanel /> : null}
      </div>
    </AppShell>
  );
}
