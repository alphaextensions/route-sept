import { skillNames } from "@/components/course/skills";
import { skillResults, type ModuleRow } from "@/lib/course/overview";

/** What the learner has done in the course, by skill. Counts of the lessons' own questions, never a level. */
export function SkillResults({ modules }: { modules: ModuleRow[] }) {
  return (
    <div className="grid w-full gap-3">
      <h3 className="font-display text-xl font-extrabold">By skill</h3>
      <ul className="divide-y-2 divide-line border-y-2 border-line">
        {skillResults(modules).map(({ skill, lessons, checkpoints, right, marked }) => (
          <li key={skill} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[8rem_1fr]">
            <p className="font-bold">{skillNames[skill]}</p>
            <div>
              <p>
                {lessons.done} of {lessons.total} lessons and {checkpoints.done} of {checkpoints.total} checkpoints done
              </p>
              <p className="text-muted">{marked ? `${right} of ${marked} questions right first time (${Math.round((right / marked) * 100)}%)` : "No questions answered to the end yet"}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        These are your best results in the lessons and checkpoints. Lessons get harder as you go, so a share is no level and no forecast of your
        result in the exam.
      </p>
    </div>
  );
}
