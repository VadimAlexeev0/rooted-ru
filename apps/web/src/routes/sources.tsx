import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { SiteFooter } from "@/components/welcome/site-footer";
import { SiteHeader } from "@/components/welcome/site-header";
import { SITE_URL } from "@/lib/site";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/sources")({
  component: Sources,
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(orpc.sources.list.queryOptions()),
  head: () => ({
    links: [{ href: `${SITE_URL}/sources`, rel: "canonical" }],
    meta: [
      { title: "Sources and licences · Rooted Russian" },
      {
        content: "Sources and licences · Rooted Russian",
        property: "og:title",
      },
      {
        content:
          "Where Rooted Russian’s words, meanings, roots, frequencies and example sentences come from, and their licences.",
        property: "og:description",
      },
      {
        content:
          "Where Rooted Russian's words, meanings, roots, frequencies and example sentences come from, and their licences.",
        name: "description",
      },
    ],
  }),
});

/** Sources and licences (plan §4 Content): built from content_source. */
function Sources() {
  const { data } = useQuery(orpc.sources.list.queryOptions());
  return (
    <>
      <SiteHeader />
      <div aria-hidden className="bg-primary/40 h-px w-full" />
      <main
        className="mx-auto grid max-w-3xl gap-8 px-4 py-10 sm:px-6"
        id="main"
      >
        <h1 className="font-headword text-[clamp(2rem,5vw,3rem)] leading-[1.1] font-medium tracking-[-0.01em]">
          Sources and licences
        </h1>
        <p className="text-muted-foreground max-w-xl">
          Every word, root and sentence in the app records where it came from.
          These are the projects it comes from, with thanks to their
          contributors.
        </p>
        <ul className="border-primary/35 grid gap-8 border-l pl-6">
          {(data ?? []).map((source) => (
            <li
              className="grid gap-1 sm:grid-cols-[12rem_1fr] sm:gap-6"
              key={source.id}
            >
              <a
                className="self-start justify-self-start font-medium underline-offset-4 hover:underline"
                href={source.url}
                rel="noreferrer"
              >
                {source.name}
              </a>
              <div className="grid gap-1">
                <p>{source.attribution}</p>
                <p className="text-muted-foreground text-sm">
                  {source.licenceUrl ? (
                    <a
                      className="inline-block py-1 underline underline-offset-4"
                      href={source.licenceUrl}
                      rel="noreferrer"
                    >
                      {source.licence}
                    </a>
                  ) : (
                    source.licence
                  )}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
