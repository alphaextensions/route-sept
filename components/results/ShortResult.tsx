import type { ReactNode, Ref } from "react";
import { Dial } from "@/components/Dial";
import type { AttemptResult } from "@/lib/attempts/types";
import { noLevel } from "@/lib/exam/evidence";
import type { ExtraTime } from "@/lib/exam/extra-time";
import { byBand } from "@/lib/exam/gaps";
import { ESTIMATE } from "@/lib/exam/level-range-text";
import { Level } from "./Level";
import { NextStep } from "./NextStep";
import { QuestionReview } from "./QuestionReview";

/** The result of a short listening test, saved or not. `children` come right after the score, `end` after the explanations. */
export function ShortResult({
  attempt,
  timeUp,
  titleRef,
  children,
  end,
}: {
  attempt: AttemptResult;
  timeUp: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
  end?: ReactNode;
}) {
  const { nclc } = attempt;
  const without = noLevel(attempt);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
      <div className="flex flex-col gap-5">
        {timeUp && (
          <p className="warning">
            <strong>Time is up.</strong> Unanswered questions count as wrong, as in the exam.
          </p>
        )}
        <div className="panel grid items-center gap-x-8 gap-y-5 p-6 sm:grid-cols-[1fr_15rem] sm:p-8">
          <div>
            <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="text-5xl">
              <span className="sr-only">Your result: </span>
              {attempt.correct} of {attempt.total}
            </h1>
            <p className="mt-2 text-xl font-bold">
              {nclc === null ? without?.label : <Level nclc={nclc} />}
            </p>
          </div>
          {nclc !== null && <Dial needles={[{ name: "Listening", level: nclc, colour: "var(--listening)" }]} className="max-w-72 max-sm:mx-auto" />}
          <p className="text-muted sm:col-span-2">
            {without ? without.reasons.join(" ") : `${ESTIMATE} Twelve questions give only a hint of your level. Harder questions count for more.`}
            <WithExtra extra={attempt.extraTime} />
          </p>
        </div>
        {children}
      </div>
      <NextStep bands={byBand(attempt.review)} advise={!without} />
      <Explanations review={attempt.review} />
      {end && <div className="border-t border-line pt-8">{end}</div>}
    </main>
  );
}

/** The result means a little less for the exam itself when there was more time. */
export const WithExtra = ({ extra }: { extra: ExtraTime }) => extra && ` You had ${extra}% extra time.`;

export function Explanations({ review }: Pick<AttemptResult, "review">) {
  return (
    <section aria-labelledby="questions" className="flex flex-col gap-4">
      <h2 id="questions" className="mt-4 text-2xl sm:text-3xl">Every question, explained</h2>
      <div className="grid gap-3">
        {review.map((item, i) => (
          <QuestionReview key={item.id} number={i + 1} item={item} />
        ))}
      </div>
    </section>
  );
}
