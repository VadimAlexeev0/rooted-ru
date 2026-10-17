import { PUBLIC_PAGES } from "./public-pages";
import { SITE_URL } from "./site";
import { articleJsonLd, jsonLd } from "./structured-data";

/** The public page entry for a path. Throws if the page isn't listed. */
export function publicPage(path: string) {
  const page = PUBLIC_PAGES.find((entry) => entry.path === path);
  if (!page) {
    throw new Error(`${path} is missing from PUBLIC_PAGES`);
  }
  return page;
}

/**
 * `head()` for a marketing page: title, description, canonical URL, social
 * card and an Article (with its author and dates) plus any extra JSON-LD.
 */
export function marketingHead({
  description,
  path,
  structuredData = [],
  title,
}: {
  description: string;
  path: string;
  structuredData?: Record<string, unknown>[];
  title: string;
}) {
  const page = publicPage(path);
  const url = `${SITE_URL}${path}`;
  const image = `${SITE_URL}/og${path}.png`;
  return {
    links: [{ href: url, rel: "canonical" }],
    meta: [
      { title: `${title} · Rooted Russian` },
      { content: description, name: "description" },
      { content: title, property: "og:title" },
      { content: description, property: "og:description" },
      { content: "article", property: "og:type" },
      { content: url, property: "og:url" },
      { content: image, property: "og:image" },
      { content: "1200", property: "og:image:width" },
      { content: "630", property: "og:image:height" },
      { content: page.updated, property: "article:modified_time" },
      { content: "Vadim Alexeev", name: "author" },
    ],
    scripts: [
      articleJsonLd({
        description,
        image,
        modified: page.updated,
        published: page.published ?? page.updated,
        title,
        url,
      }),
      ...structuredData.map((data) => jsonLd(data)),
    ],
  };
}
