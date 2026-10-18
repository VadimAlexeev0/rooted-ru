import { PART_OF_SPEECH_LABELS } from "@rooted-ru/content";
import type { PartOfSpeech } from "@rooted-ru/content";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";

import { MarketingPage, Section } from "@/components/marketing/marketing-page";
import { marketingHead, publicPage } from "@/lib/page-head";
import { orpc } from "@/utils/orpc";

const PATH = "/most-common-russian-words";
const TITLE = "The 1,000 most common Russian words";
const DESCRIPTION =
  "The 1,000 most common Russian words in frequency order, each with its stress marked, a romanisation, its part of speech and its main meaning in English.";
const LIMIT = 1000;
/** Words per section, each with its own heading and anchor. */
const PER_SECTION = 100;

const listQuery = () =>
  orpc.words.common.queryOptions({ input: { limit: LIMIT } });

export const Route = createFileRoute("/most-common-russian-words")({
  component: CommonWords,
  head: () =>
    marketingHead({ description: DESCRIPTION, path: PATH, title: TITLE }),
  loader: ({ context }) => context.queryClient.ensureQueryData(listQuery()),
});

const link = "underline underline-offset-4";
const number = (value = 0) => value.toLocaleString("en-GB");
const cell = "border-border border-t px-3 py-2.5 align-top";

function CommonWords() {
  const { data } = useQuery(listQuery());
  const words = data ?? [];
  const sections: (typeof words)[] = [];
  for (let start = 0; start < words.length; start += PER_SECTION) {
    sections.push(words.slice(start, start + PER_SECTION));
  }
  return (
    <MarketingPage
      lede={
        <>
          <p>
            These are the 1,000 Russian words you’ll meet most often, commonest
            first. Each comes with its stress marked, because written Russian
            doesn’t show it, and the meaning you need first.
          </p>
          <p className="text-muted-foreground">
            The order blends how often a word is spoken (film and TV subtitles)
            with how often it’s written (web, news and books), counting every
            form of a word together. The top of the list is the small words that
            hold every sentence together, like <span lang="ru">и</span> (and),{" "}
            <span lang="ru">в</span> (in) and <span lang="ru">не</span> (not),
            so you’ll meet them again and again.
          </p>
        </>
      }
      title={TITLE}
      updated={publicPage(PATH).updated}
    >
      <nav aria-label="Jump to words" className="grid gap-2">
        <p className="text-muted-foreground text-sm">Jump to</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {sections.map((part) => {
            const from = part[0]?.rank ?? 0;
            return (
              <li key={from}>
                <a
                  className={`${link} inline-block py-1`}
                  href={`#from-${from}`}
                >
                  {number(from)} to {number(part.at(-1)?.rank)}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      {sections.map((part) => {
        const from = part[0]?.rank ?? 0;
        const to = part.at(-1)?.rank ?? 0;
        return (
          <Section
            id={`from-${from}`}
            key={from}
            title={`Words ${number(from)} to ${number(to)}`}
          >
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">
                  Russian words {number(from)} to {number(to)} by frequency,
                  with meanings
                </caption>
                <thead>
                  <tr>
                    <th
                      className="w-12 px-3 py-2 text-sm font-semibold"
                      scope="col"
                    >
                      #
                    </th>
                    <th className="px-3 py-2 text-sm font-semibold" scope="col">
                      Russian
                    </th>
                    <th className="px-3 py-2 text-sm font-semibold" scope="col">
                      Meaning
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {part.map((row) => (
                    <tr key={row.rank}>
                      <td
                        className={`${cell} text-muted-foreground text-sm tabular-nums`}
                      >
                        {row.rank}
                      </td>
                      <th className={`${cell} font-normal`} scope="row">
                        <span className="font-headword block text-lg" lang="ru">
                          {row.lemma}
                        </span>
                        <span className="text-muted-foreground block text-sm">
                          {row.translit}
                        </span>
                      </th>
                      <td className={cell}>
                        {row.gloss}
                        <span className="text-muted-foreground block text-sm">
                          {PART_OF_SPEECH_LABELS[row.pos as PartOfSpeech] ??
                            row.pos}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        );
      })}

      <Section id="how-to-use" title="How to learn them">
        <p>
          Don’t memorise the list top to bottom in one go. Take a handful of new
          words a day and review each one just before you’d forget it. That’s
          what spaced repetition does, and it’s how{" "}
          <Link className={link} to="/how-it-works">
            Rooted Russian works
          </Link>
          : new words in this order, starting from your level, each with its
          stress, its forms and example sentences.
        </p>
        <p>
          Words come from Wiktionary and the order from open frequency data. The{" "}
          <Link className={link} to="/sources">
            sources page
          </Link>{" "}
          lists each one with its licence.
        </p>
      </Section>
    </MarketingPage>
  );
}
