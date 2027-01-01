import Link from "next/link";
import { notFound } from "next/navigation";
import { isMarked } from "@/content/course/steps";
import { withFrench } from "@/components/French";
import { count, Facts, percent } from "@/components/admin/parts";
import { StepPreview } from "@/components/admin/StepPreview";
import { PhraseList } from "@/components/course/PhraseList";
import { lessonName, lessonPath } from "@/lib/admin/lessons";
import { lessonResults, openReportsOf, stepResults } from "@/lib/admin/service";
import { requireStaff } from "@/lib/admin/staff";
import { staffTitle } from "@/lib/admin/title";
import { getLesson, getPaper, lessonOrder } from "@/lib/course/content";

export const generateMetadata = staffTitle("A lesson");

export default async function LessonPreviewPage({ params }: PageProps<"/admin/content/[lesson]">) {
  await requireStaff();
  const id = (await params).lesson;
  const paper = getPaper(id);
  const lesson = getLesson(id) ?? (paper && { ...paper, goal: "One paper of a mock exam, for learners with premium.", markedSteps: paper.steps.filter(isMarked).length });
  if (!lesson) notFound();
  const [results, steps, reports] = await Promise.all([lessonResults([id]), stepResults(id), openReportsOf(id)]);
  const result = results.get(id);
  const next = !paper && lessonOrder.slice(lessonOrder.indexOf(id) + 1).find((other) => getLesson(other));
  return (
    <main className="flex flex-col gap-8">
      <div>
        <Link href="/admin/content" prefetch={false} className="link">
          Back to the content
        </Link>
        <h1 className="mt-1 text-2xl sm:text-3xl">{withFrench(lessonName(id))}</h1>
        <p className="mt-2 max-w-3xl">{withFrench(lesson.goal)}</p>
      </div>
      <Facts
        facts={[
          ["Length", `${count(lesson.steps.length, "step")}, ${lesson.markedSteps} marked, about ${lesson.minutes} minutes`],
          ["Finished", result ? `${count(result.finished, "learner")} of ${result.started.toLocaleString("en-CA")} who started` : "Nobody has started it"],
          ["Right first time, in each learner’s best run", result?.marked ? percent(result.firstRight, result.marked) : "Nothing yet"],
          ["File", `content/course/lessons/${id}.json`],
        ]}
      />
      <section aria-labelledby="steps" className="grid gap-5">
        <div>
          <h2 id="steps">Steps</h2>
          <p className="max-w-3xl text-muted">
            As the file has them, with the answers. Learners see options and words in another order. The share under a step is of the learners who
            answered it in their latest run.
          </p>
        </div>
        <ol className="grid max-w-4xl gap-5">
          {lesson.steps.map((step, i) => (
            <StepPreview key={step.id} step={step} number={i + 1} result={steps.get(step.id)} openReports={reports.get(step.id) ?? 0} />
          ))}
        </ol>
      </section>
      {lesson.phrases.length > 0 && (
        <section aria-labelledby="phrases" className="grid gap-4">
          <h2 id="phrases">Phrases to keep</h2>
          <PhraseList phrases={lesson.phrases} />
        </section>
      )}
      {next && (
        <Link href={lessonPath(next)} prefetch={false} className="link">
          <span>Next: {withFrench(lessonName(next))}</span>
        </Link>
      )}
    </main>
  );
}
