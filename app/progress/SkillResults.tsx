import Link from "next/link";
import { paperStanding, type MockRow } from "@/lib/course/mocks";
import { skillNames } from "@/components/course/skills";
import { overTime, skillResults, taskCounts, type ModuleRow } from "@/lib/course/overview";

const finishedText = ({ lessons, right, marked }: ReturnType<typeof overTime>["week"]) =>
  lessons === 0
    ? "nothing finished"
    : `${lessons} ${lessons === 1 ? "lesson or checkpoint" : "lessons and checkpoints"} finished${marked ? `, ${right} of ${marked} exercises right first time` : ""}`;

/** In these two, the exercises are questions with a right answer, not the learner's own French. */
const EXERCISES: Partial<Record<ModuleRow["skill"], string>> = {
  writing: "Exercises about writing (not your own texts)",
  speaking: "Exercises about speaking (not your own speaking)",
};

/** What the learner has done in the course, by skill. Counts of what they did, never a level. */
export function SkillResults({ modules, mocks, now }: { modules: ModuleRow[]; mocks: MockRow[]; now: Date }) {
  const { week, before } = overTime(modules, now);
  const tasks = taskCounts(modules);
  const begun = mocks.filter(({ done }) => done > 0);
  return (
    <div className="grid w-full gap-3">
      <h3 className="font-display text-xl font-extrabold">Over time</h3>
      <dl className="grid gap-1">
        <div>
          <dt className="inline font-bold">Last 7 days: </dt>
          <dd className="inline">{finishedText(week)}</dd>
        </div>
        <div>
          <dt className="inline font-bold">Before that: </dt>
          <dd className="inline">{finishedText(before)}</dd>
        </div>
      </dl>
      <h3 className="mt-2 font-display text-xl font-extrabold">What you wrote and said</h3>
      <ul className="grid gap-1">
        <li>
          Writing tasks done: {tasks.writing.done} of {tasks.writing.total}. A text counts once it is as long as its task asks for.
        </li>
        <li>
          Speaking tasks done: {tasks.speaking.done} of {tasks.speaking.total}
        </li>
        {tasks.toFinish > 0 && <li>{tasks.toFinish === 1 ? "1 task" : `${tasks.toFinish} tasks`} skipped or only started, in lessons you have finished.</li>}
      </ul>
      <p className="text-sm text-muted">Nobody has marked your texts or your recordings, so these numbers say how much you practised, not how well.</p>
      <h3 className="mt-2 font-display text-xl font-extrabold">The lessons, by skill</h3>
      <ul className="divide-y-2 divide-line border-y-2 border-line">
        {skillResults(modules).map(({ skill, lessons, checkpoints, right, marked }) => (
          <li key={skill} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[8rem_1fr]">
            <p className="font-bold">{skillNames[skill]}</p>
            <div>
              <p>
                {lessons.done} of {lessons.total} lessons and {checkpoints.done} of {checkpoints.total} checkpoints done
              </p>
              <p className="text-muted">{marked ? `${EXERCISES[skill] ?? "Exercises"}: ${right} of ${marked} right first time` : "No lesson finished yet"}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        These are your best results in the exercises of the lessons and checkpoints. Lessons get harder as you go, so they are no level and no
        forecast of your result in the exam.
      </p>
      {begun.length > 0 && (
        <>
          <h3 className="mt-2 font-display text-xl font-extrabold">Mock exams</h3>
          <ul className="grid gap-3">
            {begun.map(({ id, title, papers }) => (
              <li key={id}>
                <Link href={`/learn/${id}`} prefetch={false} className="link">
                  {title}
                </Link>
                <ul className="grid gap-1">
                  {papers.map((paper) => (
                    <li key={paper.id}>
                      {skillNames[paper.skill]}: {paper.done ? paperStanding(paper) : "not taken yet"}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">Your best result in each paper. Only the real exam gives a score and a level.</p>
        </>
      )}
    </div>
  );
}
