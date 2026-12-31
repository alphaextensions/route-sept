import Link from "next/link";
import { PARTS, type Check, type Part } from "@/lib/checks/types";
import { partNames, partPath } from "./parts";

const discs: Record<Part, string> = {
  listening: "border-listening text-listening",
  reading: "border-reading text-reading",
  writing: "border-writing text-writing",
  speaking: "border-speaking text-speaking",
};

/** The part before each one, where that part has a clock that can end it. */
const endedByClock: Partial<Record<Part, string>> = { reading: "listening", writing: "reading" };

/** `current` is missing before the first test. */
function stateOf(part: Part, current: Part | null | undefined, started: boolean): "To do" | "In progress" | "Done" {
  if (part === current && started) return "In progress";
  return current && PARTS.indexOf(part) < PARTS.indexOf(current) ? "Done" : "To do";
}

/** The four parts with their states, and the one way on. */
export function Overview({
  check,
  started,
  minutes,
  timeUp,
  begin,
}: {
  /** The test under way. Null before the learner's first one. */
  check: Check | null;
  /** The learner has begun the current part. */
  started: boolean;
  minutes: Record<Part, number>;
  /** The clock ended the part before the current one. */
  timeUp: boolean;
  begin: () => Promise<void>;
}) {
  const current = check?.current;
  // The address keeps saying so after the learner has gone on.
  const ranOut = timeUp && current && !started && endedByClock[current];
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-5 px-5 py-10">
      {ranOut && (
        <p className="note">The time for {ranOut} ran out: your answers are saved, and unanswered questions count as wrong, as in the exam.</p>
      )}
      <div className="panel flex flex-col gap-6 p-6 sm:p-10">
        <h1 className="text-4xl sm:text-5xl">Initial test</h1>
        <p className="text-lg">Four parts, about {Object.values(minutes).reduce((sum, part) => sum + part, 0)} minutes. Stop after any part and carry on later, on any device.</p>
        <ol className="grid">
          {PARTS.map((part, i) => {
            const state = stateOf(part, current, started);
            return (
              <li key={part} className="group relative flex items-center gap-3 py-3 sm:gap-4">
                {/* The road from one part to the next. */}
                <span aria-hidden="true" className="absolute top-1/2 left-[1.375rem] h-full w-0.5 -translate-x-1/2 bg-line group-last:hidden" />
                <span
                  aria-hidden="true"
                  className={`relative grid size-11 shrink-0 place-items-center rounded-full border-2 bg-background font-display text-lg font-extrabold ${discs[part]}`}
                >
                  {state === "Done" ? (
                    <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m4 10.5 4 4 8-9" />
                    </svg>
                  ) : (
                    i + 1
                  )}
                </span>
                <span className="grow">
                  <span className="block text-lg font-bold">{partNames[part]}</span>{" "}
                  <span className="block text-muted">About {minutes[part]} minutes</span>
                </span>{" "}
                <span className={`whitespace-nowrap ${state === "To do" ? "text-muted" : "font-bold"}`}>{state}</span>
              </li>
            );
          })}
        </ol>
        {!check && (
          <form action={begin} className="grid">
            <button type="submit" className="btn">
              Start with listening
            </button>
          </form>
        )}
        {check && current && (
          <Link href={partPath(current)} className="btn">
            {started ? "Carry on with" : current === "listening" ? "Start with" : "Go on to"} {current}
          </Link>
        )}
      </div>
    </main>
  );
}
