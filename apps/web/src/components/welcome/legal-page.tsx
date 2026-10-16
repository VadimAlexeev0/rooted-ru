import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

export interface LegalSection {
  title: string;
  body: string[];
}

/** A plain-language policy page: Privacy and Terms. */
export function LegalPage({
  intro,
  sections,
  title,
}: {
  intro: string;
  sections: LegalSection[];
  title: string;
}) {
  return (
    <>
      <SiteHeader />
      <div aria-hidden className="bg-primary/40 h-px w-full" />
      <main
        className="mx-auto grid max-w-3xl gap-8 px-4 py-10 sm:px-6"
        id="main"
      >
        <h1 className="font-headword text-[clamp(2rem,5vw,3rem)] leading-[1.1] font-medium tracking-[-0.01em]">
          {title}
        </h1>
        <p className="text-muted-foreground max-w-xl">{intro}</p>
        {sections.map((section) => (
          <section
            className="border-primary/35 grid gap-3 border-l pl-6"
            key={section.title}
          >
            <h2 className="text-lg font-semibold">{section.title}</h2>
            {section.body.map((paragraph) => (
              <p className="max-w-2xl leading-relaxed" key={paragraph}>
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
