import Link from "next/link";
import { mistakesText, TIMES_RIGHT, DRILL_LENGTH, type DrillGroup } from "@/lib/course/weak-spots";
import { skillNames } from "../skills";

const BY = { third: "By difficulty", kind: "By what you hear or read" } as const;

/** The learner's mistakes of the mock exams, in groups, each with a short drill. */
export function WeakSpots({ groups, counts, practised }: {
  groups: DrillGroup[];
  counts: { left: number; ready: number; cleared: number };
  /** The learner has finished a listening or reading paper. */
  practised: boolean;
}) {
  const { left, ready, cleared } = counts;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
      <div className="grid gap-3">
        <h1 className="text-4xl sm:text-5xl">Practise your weak spots</h1>
        <p className="text-lg">
          Short drills made from your own mistakes in the listening and reading papers of the mock exams: up to {DRILL_LENGTH} questions at a time, the oldest first.
        </p>
        {left > 0 && (
          <p>
            You have {mistakesText(left)} on your list{ready < left && `, ${ready} to practise today`}. A mistake leaves the list once you get it right on {TIMES_RIGHT === 2 ? "two" : TIMES_RIGHT} different
            days. A question you didn’t answer in the paper isn’t on it.
          </p>
        )}
        {cleared > 0 && <p>You have put {mistakesText(cleared)} right for good.</p>}
      </div>
      {left === 0 ? (
        <section aria-labelledby="empty" className="panel grid justify-items-start gap-3 p-6 sm:p-8">
          <h2 id="empty" className="text-2xl sm:text-3xl">
            {practised ? "No mistakes on your list" : "Take a mock exam first"}
          </h2>
          <p className="text-lg">
            {practised
              ? "Every answer you gave in your finished papers is right by now. Another listening or reading paper shows what to work on next."
              : "Your list is made from the listening and reading papers that you finish. Take one of them, then come back here."}
          </p>
          <Link href="/learn" prefetch={false} className="btn mt-1 max-sm:w-full">
            See the mock exams in the course
          </Link>
        </section>
      ) : (
        (["listening", "reading"] as const).map((skill) => {
          const own = groups.filter((group) => group.skill === skill);
          return (
            own.length > 0 && (
              <section key={skill} aria-labelledby={skill} className="grid gap-4">
                <h2 id={skill} className="text-2xl">
                  {skillNames[skill]}
                </h2>
                {(["third", "kind"] as const).map((by) => (
                  <div key={by} className="grid gap-2">
                    <h3 id={`${skill}-${by}`} className="font-bold text-muted">
                      {BY[by]}
                    </h3>
                    <ul aria-labelledby={`${skill}-${by}`} className="panel divide-y-2 divide-line">
                      {own.filter((group) => group.by === by).map((group) => (
                        <li key={group.id}>
                          <Group {...group} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            )
          );
        })
      )}
    </main>
  );
}

function Group({ id, name, ready, later }: DrillGroup) {
  const row = "flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-5 py-3.5";
  if (!ready) {
    return (
      <p className={row}>
        <span className="font-bold">{name}</span>
        <span className="text-muted">Done for today: {mistakesText(later)} {later === 1 ? "comes" : "come"} back another day</span>
      </p>
    );
  }
  return (
    <Link href={`/practice/weak-spots/${id}`} prefetch={false} className={`${row} hover:bg-soft`}>
      <span className="font-bold text-spruce underline underline-offset-4">{name}</span>{" "}
      <span className="text-muted">{mistakesText(ready)} to practise</span>
    </Link>
  );
}
