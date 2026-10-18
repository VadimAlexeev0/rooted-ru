import { premiumLocked } from "@rooted-ru/client/billing/gate";
import { cannotLoad } from "@rooted-ru/client/online";
import { Skeleton } from "@rooted-ru/ui/components/skeleton";
import { Stressed } from "@rooted-ru/ui/components/stressed";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Lock, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";

import { AppShell } from "@/components/app-shell";
import { LoadNotice } from "@/components/load-notice";
import { OptionGroup } from "@/components/option-group";
import { PageHeader } from "@/components/page-header";
import { WordList } from "@/components/word-row";
import { orpc } from "@/utils/orpc";

const TABS = ["saved", "explore"] as const;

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

/** The page's first job (product spec §7.6): one field for every alphabet. */
function SearchBox({
  onChange,
  value,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="bg-foreground/[0.07] has-focus-visible:ring-ring/50 flex h-11 items-center gap-2 rounded-xl pl-3 has-focus-visible:ring-2">
      <Search
        aria-hidden
        className="text-muted-foreground size-[18px] shrink-0"
        strokeWidth={2.2}
      />
      <input
        aria-label="Search words"
        autoCapitalize="none"
        autoComplete="off"
        className="placeholder:text-muted-foreground h-11 min-w-0 flex-1 bg-transparent text-[17px] outline-none [&::-webkit-search-cancel-button]:hidden"
        onChange={(event) => onChange(event.target.value)}
        placeholder="Russian, English or privet"
        spellCheck={false}
        type="search"
        value={value}
      />
      {value ? (
        <button
          aria-label="Clear search"
          className="grid size-11 place-items-center"
          onClick={() => onChange("")}
          type="button"
        >
          <span className="bg-muted-foreground/60 text-background grid size-[18px] place-items-center rounded-full">
            <X aria-hidden className="size-3" strokeWidth={3} />
          </span>
        </button>
      ) : null}
    </div>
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
    return <Skeleton className="h-40 w-full rounded-2xl" />;
  }
  if (results.data.length === 0) {
    return (
      <p className="text-muted-foreground px-1 text-[15px]">
        Nothing found for “{term}”. Try the dictionary form, or English.
      </p>
    );
  }
  return <WordList words={results.data} />;
}

const SORTS = [
  { label: "Recent", value: "recent" },
  { label: "By stage", value: "stage" },
] as const;

function SavedPanel() {
  const [sort, setSort] = useState<"recent" | "stage">("recent");
  const saved = useQuery(orpc.words.saved.queryOptions({ input: { sort } }));
  const { data } = saved;
  if (cannotLoad(saved)) {
    return <LoadNotice compact query={saved} />;
  }
  if (!data) {
    return <Skeleton className="h-40 w-full rounded-2xl" />;
  }
  if (data.length === 0) {
    return (
      <div className="grid justify-items-center gap-1 px-6 py-10 text-center">
        <p className="text-[17px] font-semibold">Nothing saved yet</p>
        <p className="text-muted-foreground text-[15px]">
          Use the bookmark on any word to keep it here.
        </p>
      </div>
    );
  }
  return (
    <div className="grid gap-4 lg:max-w-3xl">
      <OptionGroup
        hideLegend
        layout="segmented"
        legend="Sort"
        onChange={setSort}
        options={SORTS}
        value={sort}
      />
      <WordList words={data} />
    </div>
  );
}

/** A set as a tile: one of its words, its name, and how far in you are. */
function ExplorePanel() {
  const sets = useQuery(orpc.collections.list.queryOptions());
  const { data } = sets;
  const { data: billing } = useQuery(orpc.billing.status.queryOptions());
  const locked = premiumLocked(billing);
  if (cannotLoad(sets)) {
    return <LoadNotice compact query={sets} />;
  }
  if (!data) {
    return <Skeleton className="h-72 w-full rounded-2xl" />;
  }
  if (data.length === 0) {
    return <p className="text-muted-foreground">No sets yet.</p>;
  }
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-0.5">
        <h2 className="text-xl font-semibold">Sets</h2>
        <p className="text-muted-foreground text-[13px]">
          Add a set’s words to your rounds
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {data.map((set) => {
          const share = set.wordCount > 0 ? set.started / set.wordCount : 0;
          return (
            <li key={set.id}>
              <Link
                className="bg-card hover:bg-card/70 focus-visible:ring-ring/50 flex h-[132px] flex-col justify-between rounded-[20px] p-4 outline-none focus-visible:ring-2"
                params={{ slug: set.slug }}
                to="/sets/$slug"
              >
                {set.headword ? (
                  <Stressed
                    className="font-headword truncate text-[28px]/10"
                    text={set.headword}
                  />
                ) : (
                  <span />
                )}
                <span className="grid grid-cols-1 gap-2">
                  <span className="flex items-baseline justify-between gap-2 text-[15px]">
                    <span className="line-clamp-2 min-w-0 leading-[19px] font-semibold">
                      {set.title}
                    </span>
                    {locked && !set.starter ? (
                      <Lock
                        aria-label="Premium"
                        className="text-muted-foreground size-3.5 shrink-0 self-center"
                      />
                    ) : (
                      <span className="text-muted-foreground">
                        {set.wordCount}
                      </span>
                    )}
                  </span>
                  <span
                    aria-label={`${set.started} of ${set.wordCount} started`}
                    className="bg-foreground/[0.08] block h-1 overflow-hidden rounded-full"
                  >
                    <span
                      className="bg-stage-solid block h-full rounded-full"
                      style={{ width: `${Math.round(share * 100)}%` }}
                    />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Words (spec §7.6, deck redesign): search on top, then Saved or Explore. */
function Words() {
  const { q, tab = "explore" } = Route.useSearch();
  const navigate = useNavigate({ from: "/words/" });
  const [query, setQuery] = useState(q ?? "");
  const term = useDebounced(query.trim());
  useEffect(() => {
    navigate({
      replace: true,
      search: (prev) => ({ ...prev, q: term || undefined }),
    });
  }, [term, navigate]);
  const saved = useQuery(
    orpc.words.saved.queryOptions({ input: { sort: "recent" } })
  );
  const savedLabel =
    saved.data && saved.data.length > 0
      ? `Saved · ${saved.data.length}`
      : "Saved";
  return (
    <AppShell wide>
      <div className="grid gap-4">
        {/* Desktops: the title, search and tabs share the top row. */}
        <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,24rem)] lg:items-end">
          <PageHeader title="Words" />
          <SearchBox onChange={setQuery} value={query} />
        </div>
        {term ? (
          <div className="lg:max-w-3xl">
            <Results term={term} />
          </div>
        ) : (
          <>
            <div className="lg:w-80">
              <OptionGroup
                hideLegend
                layout="segmented"
                legend="Words"
                onChange={(next) =>
                  navigate({ search: (prev) => ({ ...prev, tab: next }) })
                }
                options={[
                  { label: savedLabel, value: "saved" },
                  { label: "Explore", value: "explore" },
                ]}
                value={tab}
              />
            </div>
            <div className="pt-2">
              {tab === "saved" ? <SavedPanel /> : <ExplorePanel />}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
