import { withFrench } from "@/components/French";
import type { Band } from "@/lib/exam/gaps";
import { firstGap } from "@/lib/exam/gaps";
import { OpenQuestion } from "./OpenQuestion";

/** The result by kind of listening, and where to begin. `advise` false: too little was answered or heard to say where. */
export function NextStep({ bands, advise }: { bands: Band[]; advise: boolean }) {
  const gap = firstGap(bands);
  const mistakes = bands.flatMap(({ missed }) => missed).sort((a, b) => a - b);
  return (
    <section aria-labelledby="next" className="panel grid gap-6 p-6 sm:p-8">
      {!advise ? (
        <h2 id="next" className="text-2xl sm:text-3xl">Your answers by kind of question</h2>
      ) : gap ? (
        <div className="grid justify-items-start gap-3">
          <h2 id="next" className="text-2xl sm:text-3xl">Work on this next: {gap.name.toLowerCase()}</h2>
          <p className="text-lg">{withFrench(gap.advice)}</p>
          <p className="text-muted">
            You got {gap.right} of {gap.total} right at {gap.range}. That’s few questions, so take it as a place to start.
          </p>
          <OpenQuestion number={gap.missed[0]} className="btn mt-1">
            Start with question {gap.missed[0]}
          </OpenQuestion>
        </div>
      ) : (
        <div className="grid gap-3">
          <h2 id="next" className="text-2xl sm:text-3xl">You got every question right</h2>
          <p className="text-lg">This test has nothing harder for you. The explanations below still show how each answer was hidden.</p>
        </div>
      )}
      <dl className="grid gap-4 border-t-2 border-line pt-6">
        {bands.map(({ name, range, right, total }) => (
          <div key={name} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5">
            <dt>
              <span className="font-bold">{name}</span> <span className="text-sm text-muted">{range}</span>
            </dt>
            <dd className="font-bold tabular-nums">
              {right} of {total}
            </dd>
            <dd className="col-span-2 flex gap-1" aria-hidden="true">
              {Array.from({ length: total }, (_, i) => (
                <span key={i} className={`h-3 flex-1 rounded-full ${i < right ? "bg-listening" : "bg-line"}`} />
              ))}
            </dd>
          </div>
        ))}
      </dl>
      {mistakes.length > 0 && (
        <nav aria-labelledby="mistakes" className="grid gap-2">
          <p id="mistakes" className="font-bold">Questions to look at again</p>
          <div className="flex flex-wrap gap-2">
            {mistakes.map((number) => (
              <OpenQuestion key={number} number={number} />
            ))}
          </div>
        </nav>
      )}
    </section>
  );
}
