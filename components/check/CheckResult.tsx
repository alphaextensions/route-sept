import Link from "next/link";
import type { Check } from "@/lib/checks/types";
import { nextSkill } from "@/lib/exam/rough-level";
import { CheckSummary } from "./CheckSummary";
import { tipsForWriting, type TaskLimits } from "./tip-text";

/** Where to begin, from the lower of listening and reading. There is no separate reading test yet, only the explanations. */
function NextStep({ check, task }: { check: Check; task: TaskLimits }) {
  const { listening, reading, writing, speaking } = check;
  const right = { L: listening.right!, R: reading.right! };
  const tipped = [
    writing && tipsForWriting(writing.text, task).length > 0 && "writing",
    !speaking!.skipped && (speaking!.i3 || speaking!.t1) && "speaking",
  ].filter(Boolean);
  return (
    <section aria-labelledby="next" className="panel grid justify-items-start gap-3 p-6 sm:p-8">
      <h2 id="next" className="text-2xl sm:text-3xl">
        Your next step
      </h2>
      {nextSkill(right) === "R" ? (
        <>
          <p className="text-lg">
            Reading was the lower of the two. There is no separate reading test yet, so start with the reason behind each answer.
          </p>
          <Link href={`/results/${reading.attemptId}`} className="btn mt-1">
            See the reading explanations
          </Link>
        </>
      ) : (
        <>
          <p className="text-lg">
            {right.L === right.R ? "Listening and reading came out level." : "Listening was the lower of the two."} The listening
            test has 12 questions and takes a closer look.
          </p>
          <Link href="/practice/listening" className="btn mt-1">
            Take the listening test
          </Link>
        </>
      )}
      {tipped.length > 0 && <p>For {tipped.join(" and ")}, start with the tips above.</p>}
      <p>
        Then begin the course, which works on all four skills. Its first module is free.{" "}
        <Link href="/learn" prefetch={false} className="inline-flex min-h-11 items-center font-bold text-spruce underline underline-offset-4">
          Open the course
        </Link>
      </p>
    </section>
  );
}

/** The result of the latest initial test, and what to do with it. */
export function CheckResult({ check, task, begin }: { check: Check; task: TaskLimits; begin: () => Promise<void> }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
      <h1 className="text-4xl sm:text-5xl">Your result</h1>
      <CheckSummary check={check} task={task} latest />
      <NextStep check={check} task={task} />
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-3">
          <form action={begin}>
            <button type="submit" aria-describedby="again" className="btn btn-quiet">
              Take it again
            </button>
          </form>
          <Link href="/progress" className="btn btn-quiet">
            Your progress
          </Link>
        </div>
        <p id="again" className="text-sm text-pretty text-muted">
          The questions are the same, and you may have seen the answers, so a second result is less reliable. Until you finish the
          new test, your levels, tips and explanations stay on your progress page. Once it starts, you can’t open your text any more:
          copy it first if you want to keep it.
        </p>
      </div>
    </main>
  );
}
