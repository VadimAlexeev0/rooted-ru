import { Stressed } from "@rooted-ru/ui/components/stressed";
import { cn } from "@rooted-ru/ui/lib/utils";
import { useState } from "react";
import type { CSSProperties } from "react";

// The signature of the public pages (apps/web/DESIGN.md): the root ход under
// the ground line, with a real family of words hanging from it. Each layout
// has its own SVG in the figure's exact aspect ratio, so lines keep their
// shape and the words (real text, positioned in percent) sit on their ends.

interface Member {
  lemma: string;
  gloss: string;
}

const FAMILY: Member[] = [
  { gloss: "exit", lemma: "вы́ход" },
  { gloss: "entrance", lemma: "вход" },
  { gloss: "to walk", lemma: "ходи́ть" },
  { gloss: "crossing", lemma: "перехо́д" },
  { gloss: "to arrive", lemma: "приходи́ть" },
  { gloss: "to leave", lemma: "уходи́ть" },
  { gloss: "hike", lemma: "похо́д" },
];

interface Layout {
  width: number;
  height: number;
  root: [number, number];
  /** Where each word's line ends: the top centre of the word. */
  ends: [number, number][];
  path: (end: [number, number], root: [number, number]) => string;
}

// Desktop: a fan in two staggered rows, so no line crosses a word.
const WIDE: Layout = {
  ends: [
    [80, 250],
    [220, 165],
    [360, 250],
    [500, 165],
    [640, 250],
    [780, 165],
    [920, 250],
  ],
  height: 330,
  path: ([x, y], [rx, ry]) =>
    `M${rx} ${ry} C${rx} ${ry + (y - ry) * 0.6}, ${x} ${ry + (y - ry) * 0.3}, ${x} ${y}`,
  root: [500, 62],
  width: 1000,
};

// Phone: one taproot down the middle, a short branch out to each word.
const NARROW: Layout = {
  ends: [
    [96, 120],
    [294, 172],
    [96, 224],
    [294, 276],
    [96, 328],
    [294, 380],
    [96, 432],
  ],
  height: 520,
  path: ([x, y], [rx, ry]) =>
    `M${rx} ${ry} L${rx} ${y - 34} C${rx} ${y - 12}, ${x} ${y - 30}, ${x} ${y}`,
  root: [195, 62],
  width: 390,
};

/** Lines grow outward from the centre (desktop) or downward (phone). */
const delayOf = (index: number, layout: Layout) =>
  layout === WIDE ? Math.abs(index - (FAMILY.length - 1) / 2) * 90 : index * 70;

function Lines({
  active,
  className,
  layout,
}: {
  active: number | null;
  className: string;
  layout: Layout;
}) {
  return (
    <svg
      aria-hidden
      className={cn("text-primary absolute inset-0 size-full", className)}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
    >
      {layout.ends.map((end, index) => (
        <path
          className={cn(
            "root-line transition-[stroke-opacity] duration-200",
            active === index ? "[stroke-opacity:0.9]" : "[stroke-opacity:0.4]"
          )}
          d={layout.path([end[0], end[1] - 8], layout.root)}
          fill="none"
          // oxlint-disable-next-line react/no-array-index-key -- fixed list
          key={index}
          pathLength={1}
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth={1.25}
          style={{ "--delay": `${delayOf(index, layout)}ms` } as CSSProperties}
        />
      ))}
    </svg>
  );
}

const percent = (value: number, total: number) => `${(value / total) * 100}%`;

export function RootFamily({ className }: { className?: string }) {
  const [active, setActive] = useState<number | null>(null);
  return (
    <figure
      className={cn(
        "relative mx-auto aspect-[390/520] w-full max-w-[420px] sm:aspect-[1000/330] sm:max-w-none",
        className
      )}
    >
      <Lines active={active} className="sm:hidden" layout={NARROW} />
      <Lines active={active} className="hidden sm:block" layout={WIDE} />
      <p
        className="font-headword text-stress absolute top-0 left-1/2 -translate-x-1/2 text-[44px]/[52px] font-semibold sm:text-[56px]/[64px]"
        lang="ru"
      >
        ход
      </p>
      <ul aria-label="Words from the root ход">
        {FAMILY.map((member, index) => {
          const [nx, ny] = NARROW.ends[index] ?? [0, 0];
          const [wx, wy] = WIDE.ends[index] ?? [0, 0];
          return (
            <li
              className="absolute top-[var(--ny)] left-[var(--nx)] -translate-x-1/2 sm:top-[var(--wy)] sm:left-[var(--wx)]"
              key={member.lemma}
              onPointerEnter={() => setActive(index)}
              onPointerLeave={() => setActive(null)}
              style={
                {
                  "--nx": percent(nx, NARROW.width),
                  "--ny": percent(ny, NARROW.height),
                  "--wx": percent(wx, WIDE.width),
                  "--wy": percent(wy, WIDE.height),
                } as CSSProperties
              }
            >
              <span
                className="root-word grid justify-items-center text-center"
                style={
                  {
                    "--delay": `${Math.max(delayOf(index, WIDE), delayOf(index, NARROW)) + 600}ms`,
                  } as CSSProperties
                }
              >
                <Stressed
                  className="font-headword text-[22px]/[28px] whitespace-nowrap sm:text-2xl"
                  text={member.lemma}
                />
                <span className="text-muted-foreground text-[13px]/[18px]">
                  {member.gloss}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <figcaption className="sr-only">
        The root ход, meaning going, and seven everyday words that grow from it.
      </figcaption>
    </figure>
  );
}
