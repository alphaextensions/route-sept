import Link from "next/link";
import type { ReactNode } from "react";
import { withFrench } from "@/components/French";
import type { courseOverview, LessonRow } from "@/lib/course/overview";
import { neededToPass } from "@/lib/course/result";
import { minutesText } from "@/lib/course/time";
import { MOCKS_IN_PLAN, type MockRow } from "@/lib/course/mocks";
import { ModulePanel } from "./ModulePanel";

const icon = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

function standing({ kind, state, result, minutes, skipped }: LessonRow): string {
  const score = result && `${result.firstRight} of ${result.marked}`;
  if (state === "done") return `${kind === "checkpoint" ? "Passed" : "Done"}: ${score} right first time${skipped ? `. ${skipped} ${skipped === 1 ? "task" : "tasks"} to finish when you like` : ""}`;
  if (state === "failed") return `Not passed yet: ${score}, and ${neededToPass(result!.marked)} pass`;
  return `${state === "begun" ? "In progress, about" : "About"} ${minutesText(minutes!)}`;
}

function Lesson({ lesson, locked, current }: { lesson: LessonRow; locked: boolean; current: boolean }) {
  const { id, title, kind, state } = lesson;
  return (
    <li>
      <Link
        href={`/learn/${id}`}
        prefetch={false} // every row would be a request
        className="-mx-2 flex min-h-14 items-center gap-3.5 rounded-xl px-2 py-2.5 hover:bg-soft"
      >
        <span
          aria-hidden="true"
          className={`grid size-7 shrink-0 place-items-center rounded-full border-2 ${state === "done" ? "border-spruce bg-spruce text-on-spruce" : state === "new" ? "border-line text-muted" : "border-spruce text-spruce"}`}
        >
          {locked ? (
            <svg {...icon} strokeWidth={2.5} className="size-3.5">
              <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
            </svg>
          ) : state === "done" ? (
            <svg {...icon} className="size-4">
              <path d="m5 12.5 5 5 9-11" />
            </svg>
          ) : (
            state !== "new" && <span className="size-2.5 rounded-full bg-spruce" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">
            {kind === "checkpoint" ? "Checkpoint: 12 questions on this module" : withFrench(title)}
          </span>{" "}
          <span className="block text-sm text-muted">
            {standing(lesson)}
            {locked && ". Premium"}
          </span>
        </span>
        {current && <span className="shrink-0 rounded-full bg-soft px-3 py-1 text-sm font-bold">Next</span>}
      </Link>
    </li>
  );
}

/** The whole course with the learner's progress, and one way on. */
export function CourseMap({ overview, mocks, children }: { overview: ReturnType<typeof courseOverview>; mocks: MockRow[]; children?: ReactNode }) {
  const { modules, current, done, total } = overview;
  const locked = modules.filter((module) => module.locked).length;
  /** The one to go on with; when all that is open is done, the last open one. */
  const opened = current?.moduleId ?? modules.findLast((module) => !module.locked)?.id;
  const verb = current?.state === "new" && done === 0 ? "Start" : "Continue";
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-4xl sm:text-5xl">The course</h1>
          <p className="mt-3 text-lg">
            {modules.length} modules toward <strong className="text-maple">NCLC 7</strong> in all four skills. Take them in order, or open the one
            you need.
          </p>
          <p className="mt-2 text-muted">
            The people, documents, studies and figures in the lessons are invented for practice. They are not real facts or rules, unless a lesson
            is about the exam itself.
          </p>
          {mocks.length > MOCKS_IN_PLAN && <p className="mt-2 text-muted">The study plan counts three mock exams. The others are extra practice, for when you want more.</p>}
        </div>
        {children}
        <section aria-label="Where you are" className="panel grid gap-4 p-5 sm:p-7">
          <div>
            <p className="font-bold">
              {done} of {total} done
            </p>
            <div aria-hidden="true" className="mt-2 h-2.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-spruce" style={{ width: `${(done / total) * 100}%` }} />
            </div>
          </div>
          {current ? (
            <>
              <p className="text-lg">
                {current.state === "begun" ? "You are in the middle of" : "Next:"}{" "}
                <strong>
                  {current.kind === "checkpoint" ? <>the checkpoint of {withFrench(modules.find(({ id }) => id === current.moduleId)!.title)}</> : withFrench(current.title)}
                </strong>
              </p>
              <Link href={`/learn/${current.id}`} prefetch={false} className="btn sm:justify-self-start">
                {verb}
              </Link>
            </>
          ) : locked > 0 ? (
            <>
              <p className="text-lg">You have finished every lesson that is open to you. The other {locked} modules are part of premium.</p>
              <Link href="/pricing" prefetch={false} className="btn sm:justify-self-start">
                See what premium adds
              </Link>
            </>
          ) : (
            <p className="text-lg">You have finished the whole course. You can take any lesson again.</p>
          )}
        </section>
      </div>
      <ol className="grid gap-4">
        {modules.map((module, i) => (
          <li key={module.id}>
            <ModulePanel
              module={module}
              number={i + 1}
              open={module.id === opened}
              status={module.locked && module.done === 0 ? "Premium" : `${module.done} of ${module.lessons.length} done${module.locked ? ". Premium" : ""}`}
            >
              <ul className="grid">
                {module.lessons.map((lesson) => (
                  <Lesson key={lesson.id} lesson={lesson} locked={module.locked} current={lesson.id === current?.id} />
                ))}
              </ul>
            </ModulePanel>
            {mocks
              .filter(({ after }) => after === module.id)
              .map((mock) => (
                <Link key={mock.id} href={`/learn/${mock.id}`} prefetch={false} className="panel mt-4 grid min-h-20 content-center border-dashed px-4 py-4 hover:border-spruce hover:bg-soft sm:px-6">
                  <span className="font-display text-lg font-extrabold sm:text-xl">{mock.title}</span>{" "}
                  <span className="text-sm text-muted">
                    Four papers against the clock, as in TCF Canada. {mock.done} of {mock.papers.length} done
                    {module.locked && ". Premium"}
                  </span>
                </Link>
              ))}
          </li>
        ))}
      </ol>
    </main>
  );
}
