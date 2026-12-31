import Link from "next/link";
import { withFrench } from "@/components/French";
import { count, percent } from "@/components/admin/parts";
import { lessonName, lessonPath } from "@/lib/admin/lessons";
import { lessonResults } from "@/lib/admin/service";
import { requireStaff } from "@/lib/admin/staff";
import { staffTitle } from "@/lib/admin/title";
import { course, getLesson, getPaper, lessonOrder } from "@/lib/course/content";

export const generateMetadata = staffTitle("Content");

type Finished = { started: number; finished: number; firstRight: number; marked: number };
const Finished = ({ result }: { result?: Finished }) => (
  <span>
    {result
      ? `${count(result.finished, "learner")} finished, of ${result.started.toLocaleString("en-CA")}. ${result.marked ? `${percent(result.firstRight, result.marked)} right first time` : ""}`
      : "Nobody has started it"}
  </span>
);

export default async function ContentPage() {
  await requireStaff();
  const results = await lessonResults([...lessonOrder, ...course.mocks.flatMap(({ papers }) => papers.map(({ id }) => id))]);
  return (
    <main className="flex flex-col gap-8">
      <div>
        <h1 className="text-3xl sm:text-4xl">Content</h1>
        <p className="mt-2 max-w-3xl text-muted">
          Every lesson, with its answers. Nothing is changed here: lessons are files. “Right first time” is over the best run of each learner who
          finished the lesson.
        </p>
      </div>
      {course.modules.map((module, i) => (
        <section key={module.id} aria-labelledby={module.id} className="grid gap-2">
          <h2 id={module.id}>
            {i + 1}. {withFrench(module.title)}
          </h2>
          <p className="text-muted">
            {module.level}, {module.free ? "free" : "premium"}
          </p>
          <ul className="divide-y-2 divide-line border-y-2 border-line">
            {module.lessons.map(({ id, minutes, kind }) => {
              const lesson = getLesson(id);
              const result = results.get(id);
              const name = kind === "checkpoint" ? "Checkpoint" : withFrench(lessonName(id));
              return (
                <li key={id} className="grid gap-x-6 py-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)] lg:items-center">
                  {lesson ? (
                    <>
                      <Link href={lessonPath(id)} prefetch={false} className="link">
                        <span>{name}</span>
                      </Link>
                      <span className="text-muted">
                        {count(lesson.steps.length, "step")}, {minutes} minutes, {count(lesson.phrases.length, "phrase")}
                      </span>
                      <Finished result={result} />
                    </>
                  ) : (
                    <span>{name}, not written yet</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {course.mocks.map(({ id, title, papers }) => (
        <section key={id} aria-labelledby={id} className="grid gap-2">
          <h2 id={id}>{title}</h2>
          <p className="text-muted">Premium</p>
          <ul className="divide-y-2 divide-line border-y-2 border-line">
            {papers.map((paper) => (
              <li key={paper.id} className="grid gap-x-6 py-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)] lg:items-center">
                <Link href={lessonPath(paper.id)} prefetch={false} className="link">
                  <span className="capitalize">{paper.skill}</span>
                </Link>
                <span className="text-muted">
                  {count(getPaper(paper.id)!.steps.length, "step")}, {paper.minutes} minutes
                </span>
                <Finished result={results.get(paper.id)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
