/** The first stop for keyboard users, past the header to `#main`. */
export function SkipLink() {
  return (
    <a
      className="focus:bg-primary focus:text-primary-foreground sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:px-3 focus:py-2"
      href="#main"
    >
      Skip to content
    </a>
  );
}
