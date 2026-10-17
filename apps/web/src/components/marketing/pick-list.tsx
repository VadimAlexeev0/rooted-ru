import { Link } from "@tanstack/react-router";

import type { Pick } from "@/content/picks";

const link = "underline underline-offset-4";

/** A numbered list of apps, each with what it's best for and its price. */
export function PickList({ picks }: { picks: readonly Pick[] }) {
  return (
    <ol className="grid gap-8">
      {picks.map((pick, index) => (
        <li
          className="border-primary/35 grid gap-2 border-l pl-6"
          key={pick.name}
        >
          <h3 className="text-lg font-semibold">
            <span className="text-muted-foreground mr-2 font-normal tabular-nums">
              {index + 1}.
            </span>
            {pick.name}: best for {pick.bestFor}
          </h3>
          <p className="max-w-2xl leading-relaxed">{pick.summary}</p>
          <p className="text-muted-foreground text-sm">
            <span className="text-foreground font-medium">Price:</span>{" "}
            {pick.price}
          </p>
          {pick.compare ? (
            <p className="text-sm">
              <Link
                className={link}
                params={{ slug: pick.compare }}
                to="/compare/$slug"
              >
                Rooted Russian vs {pick.name}
              </Link>
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** ItemList data for the page's JSON-LD. */
export function pickListData(picks: readonly Pick[], name: string) {
  return {
    "@type": "ItemList",
    itemListElement: picks.map((pick, index) => ({
      "@type": "ListItem",
      name: pick.name,
      position: index + 1,
      url: pick.url,
    })),
    name,
  };
}
