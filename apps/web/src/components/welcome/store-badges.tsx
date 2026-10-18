import { Button } from "@rooted-ru/ui/components/button";
import { cn } from "@rooted-ru/ui/lib/utils";

import { STORE_LINKS } from "@/lib/store-links";

const STORES = [
  { href: STORE_LINKS.appStore, label: "App Store", platform: "iPhone" },
  { href: STORE_LINKS.googlePlay, label: "Google Play", platform: "Android" },
] as const;

/**
 * The two app store buttons. A store without a listing URL yet (see
 * lib/store-links.ts) shows its name marked "Soon", not a dead button.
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
          <span
            className="border-border text-muted-foreground inline-flex h-12 items-center gap-2 rounded-md border border-dashed px-5 text-base font-medium"
            key={store.label}
          >
            {store.label}
            <span className="bg-foreground/6 text-foreground/70 rounded-full px-2 py-0.5 text-xs">
              Soon
            </span>
          </span>
        )
      )}
    </div>
  );
}
