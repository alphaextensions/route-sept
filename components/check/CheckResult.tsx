import Link from "next/link";
import { withFrench } from "@/components/French";
import type { Check } from "@/lib/checks/types";
import { noLevel } from "@/lib/exam/evidence";
import { focusSkill, modulesFor, modulesText, type ModuleOutline } from "@/lib/course/focus";
import { CheckSummary } from "./CheckSummary";
import { tipsForWriting, type TaskLimits } from "./tip-text";

/** What could give a level another time, when a part has none now. */
function HowToGetLevels({ scores }: Pick<Check, "scores">) {
  const [listening, reading] = [scores.listening!, scores.reading!];
  const tooFew = [listening, reading].some((score) => noLevel({ ...score, asText: 0 }));
  return (
    <>
      {listening.asText > 0 && <p>If the recordings play next time, taking the initial test again can show a listening level.</p>}
      {tooFew && <p>For a level in both, answer at least half of the questions in each part next time.</p>}
    </>
  );
}

/** Where to begin: the first module for everyone, then the lower of listening and reading. */
function NextStep({ check, task, modules }: { check: Check; task: TaskLimits; modules: ModuleOutline[] }) {
  const { reading, writing, speaking } = check;
  const skill = focusSkill(check);
  /** Without a level in both, neither can be called the lower. */
  const compared = check.listening.right !== null && reading.right !== null;
  const taught = skill ? modulesFor(modules, skill) : [];
  const tipped = [
    writing && tipsForWriting(writing.text, task).length > 0 && "writing",
    !speaking!.skipped && (speaking!.i3 || speaking!.t1) && "speaking",
  ].filter(Boolean);
  return (
    <section aria-labelledby="next" className="panel grid justify-items-start gap-3 p-6 sm:p-8">
      <h2 id="next" className="text-2xl sm:text-3xl">
        Your next step
      </h2>
      {skill ? (
        <p className="text-lg">
          <strong className="capitalize">{skill}</strong> was the lower of listening and reading. In the course, {modulesText(taught.map(({ number }) => number))}{" "}
          {taught.length === 1 ? "teaches" : "teach"} it. Start with module 1, which is free and shows how the exam works. After it, go to module{" "}
          {taught[0].number}, “{withFrench(taught[0].title)}”: your daily page takes you there.
        </p>
      ) : (
        <p className="text-lg">
          {compared ? "Listening and reading came out level." : "This test can’t say which of listening and reading to work on first."}{" "}
          Start the course with module 1, which is free and shows how the exam works, then take the modules in order. They work on all four
          skills.
        </p>
      )}
      <Link href="/learn" prefetch={false} className="btn mt-1">
        Open the course
      </Link>
      {tipped.length > 0 && <p>For {tipped.join(" and ")}, start with the tips above.</p>}
      {compared ? (
        <p>
          {skill === "reading" ? "To see why each answer was right, open " : "For a closer look at your listening, take "}
          <Link
            href={skill === "reading" ? `/results/${reading.attemptId}` : "/practice/listening"}
            className="inline-flex min-h-11 items-center font-bold text-spruce underline underline-offset-4"
          >
            {skill === "reading" ? "the reading explanations" : "the listening test"}
          </Link>
          {skill === "reading" ? "." : ": 12 questions, then an estimate of your level."}
        </p>
      ) : (
        <HowToGetLevels scores={check.scores} />
      )}
    </section>
  );
}

/** The result of the latest initial test, and what to do with it. */
export function CheckResult({ check, task, modules, begin }: { check: Check; task: TaskLimits; modules: ModuleOutline[]; begin: () => Promise<void> }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
      <h1 className="text-4xl sm:text-5xl">Your result</h1>
      <CheckSummary check={check} task={task} latest />
      <NextStep check={check} task={task} modules={modules} />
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
