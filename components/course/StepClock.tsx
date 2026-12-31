import { useEffect, useState } from "react";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const some = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;
/** "4 minutes 10 seconds". */
export function usedText(seconds: number): string {
  const [minutes, rest] = [Math.floor(seconds / 60), seconds % 60];
  return [minutes && some(minutes, "minute"), (rest || !minutes) && some(rest, "second")].filter(Boolean).join(" ");
}

/**
 * A clock that the learner may start on a step. It counts up, never says a time unasked and never stops anyone. `over`: the
 * step is answered, so it says the time used. `hint`: how long the exam gives.
 */
export function StepClock({ over, hint }: { over: boolean; hint: string }) {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (startedAt === null || over) return;
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, [startedAt, over]);
  const seconds = startedAt === null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));
  if (startedAt === null && over) return null;
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1">
      {over ? (
        <p>
          You used <strong>{usedText(seconds)}</strong>. {hint}
        </p>
      ) : startedAt === null ? (
        <button
          type="button"
          onClick={() => {
            const start = performance.now();
            setStartedAt(start);
            setNow(start);
          }}
          className="link cursor-pointer"
        >
          Time myself on this step
        </button>
      ) : (
        <>
          <span role="timer" className="rounded-lg bg-soft px-3 py-1 font-display text-lg font-bold whitespace-nowrap tabular-nums">
            <span className="sr-only">Time used </span>
            {clock(seconds)}
          </span>
          <button type="button" onClick={() => setStartedAt(null)} className="link cursor-pointer">
            Stop timing
          </button>
        </>
      )}
      <p role="status" className={over ? "sr-only" : "text-sm text-muted empty:sr-only"}>
        {!over && startedAt !== null && `The clock is running. ${hint}`}
      </p>
    </div>
  );
}
