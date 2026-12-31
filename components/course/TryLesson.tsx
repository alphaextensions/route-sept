"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Step } from "@/content/course/steps";
import { Choice } from "./steps/Choice";
import { Teach } from "./steps/Teach";

/** Leaves the fourth option in the last place: the explanation calls it "the last option". */
const SEED = "try";

/** Two steps of a real lesson, with the player's own screens. Nothing is saved. `lesson`: where they come from. */
export function TryLesson({
  teach,
  choice,
  lesson,
}: {
  teach: Extract<Step, { type: "explain" }>;
  choice: Extract<Step, { type: "choice" }>;
  lesson: { id: string; title: string; total: number };
}) {
  const [position, setPosition] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(0);
  useEffect(() => {
    if (shown.current === position) return;
    shown.current = position;
    box.current!.scrollIntoView({ block: "start" });
    box.current!.querySelector<HTMLElement>("h2")!.focus({ preventScroll: true });
  }, [position]);
  return (
    <div ref={box} className="panel flex scroll-mt-6 flex-col gap-5 p-5 sm:p-8">
      {position === 0 && <Teach step={teach} onNext={() => setPosition(1)} />}
      {position === 1 && <Choice step={choice} seed={SEED} answered={false} onAnswer={() => {}} onNext={() => setPosition(2)} />}
      {position === 2 && (
        <>
          <h2 tabIndex={-1} className="text-[1.375rem] sm:text-2xl">
            That was 2 of the {lesson.total} steps
          </h2>
          <p className="text-lg">
            The lesson goes on with more practice, then a listening, a reading and a speaking task. It’s part of the free module.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href={`/learn/${lesson.id}`} prefetch={false} className="btn max-sm:w-full">
              Take the whole lesson, free
            </Link>
            <button type="button" onClick={() => setPosition(0)} className="link cursor-pointer">
              See the two steps again
            </button>
          </div>
        </>
      )}
    </div>
  );
}
