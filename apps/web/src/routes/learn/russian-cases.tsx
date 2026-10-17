import { Link, createFileRoute } from "@tanstack/react-router";

import { FaqList } from "@/components/marketing/faq-list";
import { MarketingPage, Section } from "@/components/marketing/marketing-page";
import { marketingHead, publicPage } from "@/lib/page-head";
import type { FaqItem } from "@/lib/structured-data";
import { faqPageData } from "@/lib/structured-data";

const PATH = "/learn/russian-cases";
const TITLE = "The six Russian cases, the short version";
const DESCRIPTION =
  "What each of the six Russian cases does, the question it answers, and how стол, кни́га and окно́ change in each, with stress marked. A one-page explainer.";

const CASES = [
  {
    example: "Кни́га на столе́.",
    exampleEn: "The book is on the table.",
    job: "The subject: who or what does the action. The dictionary form.",
    name: "Nominative",
    questions: "кто? что?",
  },
  {
    example: "У меня́ нет кни́ги.",
    exampleEn: "I don’t have a book.",
    job: "Of: possession, absence after нет, and after numbers and amounts.",
    name: "Genitive",
    questions: "кого́? чего́?",
  },
  {
    example: "Я дал кни́гу дру́гу.",
    exampleEn: "I gave the book to a friend.",
    job: "To or for: who receives something. Also how someone feels: мне хо́лодно (I’m cold).",
    name: "Dative",
    questions: "кому́? чему́?",
  },
  {
    example: "Я чита́ю кни́гу.",
    exampleEn: "I’m reading a book.",
    job: "The direct object, and where you’re going with в or на: в шко́лу (to school).",
    name: "Accusative",
    questions: "кого́? что?",
  },
  {
    example: "Я пишу́ ру́чкой.",
    exampleEn: "I write with a pen.",
    job: "With or by means of, and jobs and roles: рабо́таю врачо́м (I work as a doctor).",
    name: "Instrumental",
    questions: "кем? чем?",
  },
  {
    example: "Мы говори́м о кни́ге.",
    exampleEn: "We’re talking about the book.",
    job: "About (о), and where something is with в or на: в Москве́ (in Moscow).",
    name: "Prepositional",
    questions: "о ком? о чём?",
  },
] as const;

const FORMS = [
  ["Nominative", "стол", "кни́га", "окно́"],
  ["Genitive", "стола́", "кни́ги", "окна́"],
  ["Dative", "столу́", "кни́ге", "окну́"],
  ["Accusative", "стол", "кни́гу", "окно́"],
  ["Instrumental", "столо́м", "кни́гой", "окно́м"],
  ["Prepositional", "(о) столе́", "(о) кни́ге", "(об) окне́"],
] as const;

const QUESTIONS: FaqItem[] = [
  {
    answer: [
      "Yes, if you want to speak correctly, but not before you have words to put in them. Get an ending wrong and you sound a little funny, but people still understand you. Without the word, there’s nothing to say.",
    ],
    question: "Do I need to learn the cases?",
  },
  {
    answer: [
      "Learn which case each common preposition takes (в and на take the prepositional for where, the accusative for where to), and notice endings in words you already know. Patterns stick far better on familiar words than in tables of strangers.",
    ],
    question: "What’s the fastest way to learn them?",
  },
  {
    answer: [
      "No. Rooted Russian teaches vocabulary. Every word page shows the word’s forms, case by case, but there are no grammar lessons.",
    ],
    question: "Does Rooted Russian teach the cases?",
  },
];

export const Route = createFileRoute("/learn/russian-cases")({
  component: RussianCases,
  head: () =>
    marketingHead({
      description: DESCRIPTION,
      path: PATH,
      structuredData: [faqPageData(QUESTIONS)],
      title: TITLE,
    }),
});

const link = "underline underline-offset-4";
const cell = "border-border border-t px-3 py-3 align-top";

function RussianCases() {
  return (
    <MarketingPage
      lede={
        <>
          <p>
            A Russian noun changes its ending to show its job in the sentence.
            There are six cases: nominative (the subject), genitive (of), dative
            (to or for), accusative (the object), instrumental (with) and
            prepositional (about, and where).
          </p>
          <p className="text-muted-foreground">
            Duolingo learners often say the cases are taught by trial and error.
            This page is the short version: what each case does, the question it
            answers, and what the endings look like.
          </p>
        </>
      }
      title={TITLE}
      updated={publicPage(PATH).updated}
    >
      <Section id="six-cases" title="What each case does">
        <div className="grid gap-6">
          {CASES.map((item) => (
            <div
              className="border-primary/35 grid gap-1 border-l pl-6"
              key={item.name}
            >
              <h3 className="text-lg font-semibold">
                {item.name}{" "}
                <span
                  className="font-headword text-muted-foreground font-normal"
                  lang="ru"
                >
                  {item.questions}
                </span>
              </h3>
              <p>{item.job}</p>
              <p>
                <span className="font-headword" lang="ru">
                  {item.example}
                </span>{" "}
                <span className="text-muted-foreground">{item.exampleEn}</span>
              </p>
            </div>
          ))}
        </div>
      </Section>

      <Section id="endings" title="One word of each gender, in all six">
        <p>
          Singular endings for a masculine, a feminine and a neuter noun. The
          stress is marked: стол moves its stress to the ending, кни́га keeps it
          on the stem.
        </p>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[28rem] border-collapse text-left">
            <caption className="sr-only">
              стол (table), кни́га (book) and окно́ (window) in the six cases
            </caption>
            <thead>
              <tr>
                <th className="px-3 py-2 font-semibold" scope="col">
                  Case
                </th>
                <th className="px-3 py-2 font-semibold" scope="col">
                  Masculine: table
                </th>
                <th className="px-3 py-2 font-semibold" scope="col">
                  Feminine: book
                </th>
                <th className="px-3 py-2 font-semibold" scope="col">
                  Neuter: window
                </th>
              </tr>
            </thead>
            <tbody>
              {FORMS.map(([name, ...forms]) => (
                <tr key={name}>
                  <th
                    className={`${cell} text-muted-foreground font-normal`}
                    scope="row"
                  >
                    {name}
                  </th>
                  {forms.map((form) => (
                    <td
                      className={`${cell} font-headword text-lg`}
                      key={form}
                      lang="ru"
                    >
                      {form}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          One twist: for living masculine nouns, the accusative looks like the
          genitive. Я ви́жу стол (I see the table), but я ви́жу бра́та (I see my
          brother).
        </p>
      </Section>

      <Section id="why-hard" title="Why cases feel hard">
        <p>
          Six cases, three genders, singular and plural, and stress that can
          move: it’s a lot of endings. Most of them become familiar through
          words you already know well, which is why vocabulary comes first. When
          вы́ход (exit) and кни́га are old friends, нет вы́хода and о кни́ге are
          easy to notice.
        </p>
        <p>
          In Rooted Russian every word page shows the word’s forms, case by
          case, with stress marked. See{" "}
          <Link
            className={link}
            params={{ slug: "russian-stress" }}
            to="/learn/$slug"
          >
            why stress matters
          </Link>
          .
        </p>
      </Section>

      <Section id="questions" title="Questions">
        <FaqList items={QUESTIONS} />
      </Section>
    </MarketingPage>
  );
}
