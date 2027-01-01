import Link from "next/link";
import { languagesOf } from "@/lib/course/language";
import { isFirstTime, neededToPass, passed } from "@/lib/course/result";
import { unbroken, withFrench } from "@/components/French";
import { isMarked, isTask, type Step } from "@/content/course/steps";
import type { LessonState } from "./lesson-session";
import type { LessonForPlayer, LessonLink, NextLesson } from "./LessonPlayer";
import { PhraseList } from "./PhraseList";
import { SaveNotice } from "./SaveNotice";
import { stepNames, stepText } from "./step-names";

/** The end of a run: what was right first time, what comes next, and the way to do it again. */
export function LessonEnd({
  lesson,
  covers,
  next,
  state,
  onGoTo,
  onRestart,
}: {
  lesson: LessonForPlayer;
  /** The lessons that a checkpoint asks about. Empty for a lesson. */
  covers: LessonLink[];
  next: NextLesson | null;
  state: LessonState;
  onGoTo: (position: number) => void;
  onRestart: () => void;
}) {
  const { result, best, answers } = state;
  const checkpoint = lesson.kind === "checkpoint";
  const good = !checkpoint || passed(result);
  const missed = lesson.steps.flatMap((step, position) => (isMarked(step) && !isFirstTime(answers, step.id) ? [{ step, position }] : []));
  /** Writing and speaking tasks that wait for another time. */
  const skipped = lesson.steps.flatMap((step, position) => (isTask(step) && answers[step.id]?.right === false ? [{ step, position }] : []));
  const revisit = covers
    .map((covered) => ({ ...covered, count: missed.filter(({ step }) => step.lesson === covered.id).length }))
    .filter(({ count }) => count > 0);
  const passedBefore = !good && best !== null && passed(best);

  const onward = next && (
    <Link key="onward" href={`/learn/${next.id}`} prefetch={false} className={`btn max-sm:w-full ${good ? "" : "btn-quiet"}`}>
      {next.locked ? "See what premium adds" : next.kind === "checkpoint" ? "Go on to the checkpoint" : "Go on to the next lesson"}
    </Link>
  );
  const again = (
    <button
      key="again"
      type="button"
      onClick={onRestart}
      aria-disabled={state.restarting}
      className={`btn max-sm:w-full ${good ? "btn-quiet" : ""}`}
    >
      {state.restarting ? "Starting again…" : "Take it again"}
    </button>
  );

  return (
    <div className="grid gap-8">
      <section aria-labelledby="end" className="panel grid gap-4 p-6 sm:p-8">
        <h2 id="end" tabIndex={-1} className="text-3xl sm:text-4xl">
          {!checkpoint ? "Lesson done" : good ? "Checkpoint passed" : "Not passed yet"}
        </h2>
        <p className="text-xl font-bold">
          {result.firstRight} of {result.marked} right first time
        </p>
        <div aria-hidden="true" className="flex gap-1">
          {lesson.steps.filter(isMarked).map(({ id }) => (
            <span key={id} className={`h-2.5 flex-1 rounded-full ${isFirstTime(answers, id) ? "bg-spruce" : "bg-line"}`} />
          ))}
        </div>
        {checkpoint && (
          <p className="text-lg">
            {good
              ? `You need ${neededToPass(result.marked)} to pass, and you have them.${next ? " Go on to the next module." : ""}`
              : passedBefore
                ? `You passed this checkpoint before, with ${best.firstRight} of ${best.marked}. That result is kept.`
                : `You need ${neededToPass(result.marked)} to pass. Look at the lessons below again, then take the checkpoint once more. Your best result is kept.`}
          </p>
        )}
        {!checkpoint && missed.length === 0 && (
          <p className="text-lg">Every {skipped.length > 0 ? "question you answered" : "answer"} was right first time.</p>
        )}
        {skipped.length > 0 && (
          <p className="text-lg">
            {skipped.length === 1 ? "One task isn’t" : `${skipped.length} tasks aren’t`} done yet: skipped, or shorter than asked. {skipped.length === 1 ? "It waits" : "They wait"} for you below, for when you have
            the time and a quiet place.
          </p>
        )}
        {state.unsaved && state.notice && <SaveNotice notice={state.notice} work="Your answers are" />}
      </section>

      {revisit.length > 0 && (
        <section aria-labelledby="revisit" className="grid gap-4">
          <h2 id="revisit" className="text-2xl">
            {good ? "Worth another look" : "Lessons to revisit"}
          </h2>
          <ul className="grid gap-3">
            {revisit.map(({ id, title, count }) => (
              <li key={id}>
                <Link
                  href={`/learn/${id}`}
                  prefetch={false}
                  className="panel flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-5 py-3.5 hover:border-spruce hover:bg-soft"
                >
                  <span className="font-bold text-spruce underline underline-offset-4">{withFrench(title)}</span>
                  <span className="text-muted">
                    {count} {count === 1 ? "question" : "questions"} missed
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {skipped.length > 0 && (
        <section aria-labelledby="skipped" className="grid gap-4">
          <h2 id="skipped" className="text-2xl">
            {skipped.length === 1 ? "A task to finish" : "Tasks to finish"}
          </h2>
          <StepList steps={skipped} onGoTo={onGoTo} />
        </section>
      )}

      {!checkpoint && missed.length > 0 && (
        <section aria-labelledby="missed" className="grid gap-4">
          <h2 id="missed" className="text-2xl">
            Steps to look at again
          </h2>
          <StepList steps={missed} onGoTo={onGoTo} />
        </section>
      )}

      {lesson.phrases.length > 0 && (
        <section aria-labelledby="phrases" className="grid gap-4">
          <div>
            <h2 id="phrases" className="text-2xl">
              Phrases to keep
            </h2>
            <p className="mt-1 text-muted">These {lesson.phrases.length} phrases join your review. You see them again the day after you finish this lesson, then at growing intervals.</p>
          </div>
          <PhraseList phrases={lesson.phrases} />
        </section>
      )}

      <section aria-labelledby="next" className="grid gap-4 border-t-2 border-line pt-6">
        <h2 id="next" className="text-2xl">
          What next?
        </h2>
        {next && (
          <p className="text-lg">
            {next.kind === "checkpoint" ? "Next: the checkpoint of this module, 12 questions." : <>Next lesson: {withFrench(next.title)}.</>}
            {next.locked && " It is part of premium."}
          </p>
        )}
        {!next && good && (
          <div className="grid gap-3 text-lg">
            <p>
              You have reached the end of the course. Well done: the French you have built here is yours. To keep it fresh:
            </p>
            <ul className="grid gap-1">
              <li>
                <Link href="/review" prefetch={false} className="link">
                  Review your phrases
                </Link>{" "}
                for a few minutes on most days.
              </li>
              <li>
                <Link href="/start" prefetch={false} className="link">
                  Take the initial test again
                </Link>{" "}
                to see where you stand now.
              </li>
              <li>
                <Link href="/progress" prefetch={false} className="link">
                  Look at your progress
                </Link>{" "}
                and choose the skill to work on next.
              </li>
            </ul>
          </div>
        )}
        {!next && !good && <p className="text-lg">This is the last checkpoint of the course. Take it again when you are ready.</p>}
        <div className="flex flex-wrap gap-3">
          {good ? [onward, again] : [again, onward]}
          <Link href="/learn" prefetch={false} className="link px-2 max-sm:w-full max-sm:justify-center">
            Back to the course
          </Link>
        </div>
        <div role="alert" className="empty:sr-only">
          {state.restartNotice && (
            <p className="note">
              {state.restartNotice === "unreachable"
                ? "Starting again needs a connection. Try again when it returns."
                : "We couldn’t start it again. Load the page again, then try once more."}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

/** Steps of this lesson, to go to. */
function StepList({ steps, onGoTo }: { steps: { step: Step; position: number }[]; onGoTo: (position: number) => void }) {
  return (
    <ul className="panel divide-y-2 divide-line">
      {steps.map(({ step, position }) => {
        const text = stepText(step);
        const french = languagesOf([text])[0] === "fr";
        return (
          <li key={step.id}>
            <button
              type="button"
              onClick={() => onGoTo(position)}
              className="grid min-h-14 w-full cursor-pointer gap-0.5 px-5 py-3 text-left first:rounded-t-3xl last:rounded-b-3xl hover:bg-soft"
            >
              <span className="text-sm text-muted">
                Step {position + 1}: {stepNames[step.type]}
              </span>
              <span lang={french ? "fr" : undefined} className="font-bold text-spruce underline underline-offset-4">
                {french ? unbroken(text) : withFrench(text)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
