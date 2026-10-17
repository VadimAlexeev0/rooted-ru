import { Button } from "@rooted-ru/ui/components/button";
import { cn } from "@rooted-ru/ui/lib/utils";

import { STORE_LINKS } from "@/lib/store-links";

const STORES = [
  { href: STORE_LINKS.appStore, label: "App Store", platform: "iPhone" },
  { href: STORE_LINKS.googlePlay, label: "Google Play", platform: "Android" },
] as const;

/**
 * The two app store buttons. A store without a listing URL yet (see
 * lib/store-links.ts) shows its button disabled.
 */
export function StoreBadges({
  className,
  variant = "outline",
}: {
  className?: string;
  variant?: "default" | "outline";
}) {
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      {STORES.map((store) =>
        store.href ? (
          <Button
            key={store.label}
            nativeButton={false}
            render={
              // oxlint-disable-next-line jsx-a11y/anchor-has-content -- the Button supplies the children
              <a
                aria-label={`Get Rooted Russian for ${store.platform} on ${store.label}`}
                href={store.href}
                rel="noopener"
              />
            }
            size="lg"
            variant={variant}
          >
            {store.label}
          </Button>
        ) : (
          <Button disabled key={store.label} size="lg" variant={variant}>
            {store.label}
          </Button>
        )
      )}
    </div>
  );
}
