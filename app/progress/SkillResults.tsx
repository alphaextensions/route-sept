import Link from "next/link";
import { paperStanding, type MockRow } from "@/lib/course/mocks";
import { skillNames } from "@/components/course/skills";
import { skillResults, type ModuleRow } from "@/lib/course/overview";

/** What the learner has done in the course, by skill. Counts of the lessons' own questions, never a level. */
export function SkillResults({ modules, mocks }: { modules: ModuleRow[]; mocks: MockRow[] }) {
  const begun = mocks.filter(({ done }) => done > 0);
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
