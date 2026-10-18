import { cn } from "@rooted-ru/ui/lib/utils";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const SIZE = 200;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2 - 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const DISC = SIZE - 56;
const DAYS = 7;
const SEGMENT = CIRCUMFERENCE / DAYS;
const GAP = STROKE + 7;
const ARC = SEGMENT - GAP;
const HOLD_MS = 2100;
const RELEASE_MS = 420;
const SEEDS = Array.from({ length: DAYS }, (_, day) => day);

const rotation = (day: number) =>
  -90 + (day * 360) / DAYS + ((GAP / 2) * 360) / CIRCUMFERENCE;

/**
 * The pledge: press and hold (pointer, or Space/Enter) while seven arcs
 * fill one day at a time. Letting go early runs the ring back down. A
 * screen reader's activation can't be held, so it commits at once.
 */
export function HoldToCommit({
  label,
  onCommit,
}: {
  label: string;
  onCommit: () => void;
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const frame = useRef(0);
  const value = useRef(0);
  const commit = useRef(onCommit);

  useEffect(() => {
    commit.current = onCommit;
  }, [onCommit]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // One loop: rises linearly while held, eases back to zero when let go.
  const run = (rising: boolean) => {
    cancelAnimationFrame(frame.current);
    let last = performance.now();
    const step = (now: number) => {
      const elapsed = now - last;
      last = now;
      const next = rising
        ? Math.min(1, value.current + elapsed / HOLD_MS)
        : Math.max(0, value.current - elapsed / RELEASE_MS);
      value.current = next;
      setProgress(next);
      if (rising && next >= 1) {
        setDone(true);
        setHolding(false);
        commit.current();
        return;
      }
      if (rising || next > 0) {
        frame.current = requestAnimationFrame(step);
      }
    };
    frame.current = requestAnimationFrame(step);
  };

  const finish = () => {
    cancelAnimationFrame(frame.current);
    value.current = 1;
    setProgress(1);
    setDone(true);
    setHolding(false);
    commit.current();
  };

  const start = () => {
    if (done || holding) {
      return;
    }
    setHolding(true);
    run(true);
  };
  const stop = () => {
    if (done || !holding) {
      return;
    }
    setHolding(false);
    run(false);
  };

  const day = done ? DAYS : Math.floor(progress * DAYS + 0.001);
  let center = (
    <span className="text-[17px]/[22px] font-semibold">
      Hold to
      <br />
      commit
    </span>
  );
  if (done) {
    center = (
      <Check
        aria-hidden
        className="animate-in zoom-in-50 size-14 duration-300"
        strokeWidth={2.5}
      />
    );
  } else if (day > 0) {
    center = (
      <span className="grid justify-items-center">
        <span
          className="font-headword animate-in zoom-in-75 text-[52px]/[64px] font-semibold duration-150"
          key={day}
        >
          {day}
        </span>
        <span className="text-primary-foreground/80 text-sm font-medium">
          {day === 1 ? "day" : "days"}
        </span>
      </span>
    );
  }

  return (
    <button
      aria-label={done ? `${label}: done` : label}
      className="group focus-visible:ring-ring/60 relative grid touch-none rounded-full outline-none select-none focus-visible:ring-4"
      onClick={(event) => {
        // detail 0: a click with no pointer and no key held here, as a
        // screen reader or switch sends. A key hold leaves the ring moving.
        if (event.detail === 0 && !done && value.current === 0) {
          finish();
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
          event.preventDefault();
          start();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === " " || event.key === "Enter") {
          stop();
        }
      }}
      onPointerCancel={stop}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        start();
      }}
      onPointerUp={stop}
      style={{ height: SIZE, width: SIZE }}
      type="button"
    >
      <span
        aria-hidden
        className={cn(
          "bg-primary absolute rounded-full transition-[opacity,scale] ease-out",
          done ? "scale-[1.7] opacity-0 duration-900" : "duration-100"
        )}
        style={
          done
            ? { inset: (SIZE - DISC) / 2 }
            : {
                inset: (SIZE - DISC) / 2,
                opacity: progress * 0.18,
                scale: String(0.9 + progress * 0.22),
              }
        }
      />
      <svg
        aria-hidden
        className="absolute inset-0"
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        width={SIZE}
      >
        {SEEDS.map((index) => {
          const filled = Math.min(1, Math.max(0, progress * DAYS - index));
          return (
            <g
              key={index}
              transform={`rotate(${rotation(index)} ${SIZE / 2} ${SIZE / 2})`}
            >
              <circle
                className="stroke-border"
                cx={SIZE / 2}
                cy={SIZE / 2}
                fill="none"
                r={RADIUS}
                strokeDasharray={`${ARC} ${CIRCUMFERENCE}`}
                strokeLinecap="round"
                strokeWidth={STROKE}
              />
              {filled > 0 ? (
                <circle
                  className="stroke-primary"
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  fill="none"
                  r={RADIUS}
                  strokeDasharray={`${ARC * filled} ${CIRCUMFERENCE}`}
                  strokeLinecap="round"
                  strokeWidth={STROKE}
                />
              ) : null}
            </g>
          );
        })}
      </svg>
      <span
        className={cn(
          "bg-primary text-primary-foreground absolute grid place-items-center rounded-full text-center shadow-[0_10px_28px_rgba(31,90,66,0.28)] transition-[scale] ease-out",
          holding ? "scale-90 duration-[2100ms]" : "duration-300",
          done && "animate-in zoom-in-110"
        )}
        style={{ inset: (SIZE - DISC) / 2 }}
      >
        {center}
      </span>
    </button>
  );
}
