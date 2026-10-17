import type { FaqItem } from "@/lib/structured-data";

/**
 * Questions and answers as headings and paragraphs. The page passes the
 * same items to `faqPageData` for its FAQPage JSON-LD.
 */
export function FaqList({
  headingLevel = "h3",
  items,
}: {
  headingLevel?: "h2" | "h3";
  items: readonly FaqItem[];
}) {
  const Heading = headingLevel;
  return (
    <div className="grid gap-8">
      {items.map((item) => (
        <div
          className="border-primary/35 grid gap-3 border-l pl-6"
          key={item.question}
        >
          <Heading className="text-lg font-semibold">{item.question}</Heading>
          {item.answer.map((paragraph) => (
            <p className="max-w-2xl leading-relaxed" key={paragraph}>
              {paragraph}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}
