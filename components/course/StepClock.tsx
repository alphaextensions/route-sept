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
  const [running, setRunning] = useState(false);
  /** In milliseconds. The time in which the step stands answered isn't in it. */
  const [used, setUsed] = useState(0);
  useEffect(() => {
    if (!running || over) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const passed = now - last;
      last = now;
      setUsed((used) => used + passed);
    }, 250);
    return () => clearInterval(timer);
  }, [running, over]);
  const seconds = Math.floor(used / 1000);
  if (!running && over) return null;
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1">
      {over ? (
        <p>
          You used <strong>{usedText(seconds)}</strong>. {hint}
        </p>
      ) : (
        <>
          {running && (
            <span role="timer" className="rounded-lg bg-soft px-3 py-1 font-display text-lg font-bold whitespace-nowrap tabular-nums">
              <span className="sr-only">Time used </span>
              {clock(seconds)}
            </span>
          )}
          {/* One button for both, so that it keeps the focus. */}
          <button
            type="button"
            onClick={() => {
              if (!running) setUsed(0);
              setRunning(!running);
            }}
            className="link cursor-pointer"
          >
            {running ? "Stop timing" : "Time myself on this step"}
          </button>
        </>
      )}
      <p role="status" className={over ? "sr-only" : "text-sm text-muted empty:sr-only"}>
        {!over && running && `The clock is running. ${hint}`}
      </p>
    </div>
  );
}
