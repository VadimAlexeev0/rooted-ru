import { Link } from "@tanstack/react-router";

import { Wordmark } from "../wordmark";

const linkClass =
  "text-foreground inline-block py-1 underline underline-offset-4";

const LEARN_MORE = [
  { label: "How it works", to: "/how-it-works" },
  { label: "Questions and answers", to: "/faq" },
  { label: "Guides", to: "/learn" },
  { label: "Most common Russian words", to: "/most-common-russian-words" },
  { label: "Compare apps", to: "/compare" },
  {
    label: "Best Russian vocabulary apps",
    to: "/best-russian-vocabulary-apps",
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-border mx-auto grid max-w-[1200px] gap-6 border-t px-4 py-10 sm:grid-cols-12 sm:px-6">
      <Wordmark className="sm:col-span-3" />
      <nav aria-label="Learn more" className="sm:col-span-3">
        <ul className="grid gap-1 text-sm">
          {LEARN_MORE.map((item) => (
            <li key={item.to}>
              <Link className={linkClass} to={item.to}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <p className="text-muted-foreground text-sm sm:col-span-4">
        Words, forms and meanings come from Wiktionary contributors; example
        sentences from Tatoeba contributors.{" "}
        <Link className={linkClass} to="/sources">
          Sources and licences
        </Link>{" "}
        ·{" "}
        <Link className={linkClass} to="/privacy">
          Privacy
        </Link>{" "}
        ·{" "}
        <Link className={linkClass} to="/terms">
          Terms
        </Link>
      </p>
      <Link
        className="-ml-2 px-2 py-3 text-sm underline-offset-4 hover:underline sm:col-span-2 sm:-mr-2 sm:ml-0 sm:justify-self-end"
        to="/login"
      >
        Sign in
      </Link>
    </footer>
  );
}
