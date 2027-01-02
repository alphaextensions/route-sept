import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckSummary } from "@/components/check/CheckSummary";
import { Dial } from "@/components/Dial";
import { LocalDate } from "@/components/LocalDate";
import { Level } from "@/components/results/Level";
import { LevelChart } from "@/components/results/LevelChart";
import { RepeatTest } from "@/components/results/RepeatTest";
import { listResults, settleUnfinished } from "@/lib/attempts/service";
import { requireUser } from "@/lib/auth";
import { latestCheck, latestFinishedCheck, WRITING_TASK } from "@/lib/checks/service";
import { getWritingTask } from "@/lib/content";
import { hasPremium } from "@/lib/course/access";
import { course } from "@/lib/course/content";
import { mockRows } from "@/lib/course/mocks";
import { courseOverview } from "@/lib/course/overview";
import { getProgress } from "@/lib/course/progress";
import { noLevel } from "@/lib/exam/evidence";
import { ESTIMATE } from "@/lib/exam/level-range-text";
import { formatDate } from "@/lib/format-date";
import { signOut } from "./actions";
import { SkillResults } from "./SkillResults";
import { Unfinished } from "./Unfinished";

export const metadata: Metadata = { title: "Your progress · Route Sept" };

const initialTest =
  "It covers all four skills in about 25 minutes: a rough level for listening and reading, and tips for writing and speaking.";

/** The number in ?page=2. Anything else is the first page. */
const pageFrom = (value: string | string[] | undefined) => (typeof value === "string" && /^[1-9]\d{0,3}$/.test(value) ? Number(value) : 1);
const addressOf = (page: number) => (page === 1 ? "/progress" : `/progress?page=${page}`);

export default async function ProgressPage({ searchParams }: PageProps<"/progress">) {
  const user = await requireUser();
  const page = pageFrom((await searchParams).page);
  // First, because it may turn an old test into a result.
  const unfinished = page === 1 ? await settleUnfinished(user.id) : [];
  const { results, more } = await listResults(user.id, page);
  if (page > 1 && !results.length) redirect("/progress");
  const latest = page === 1 ? await latestCheck(user.id) : null;
  const underWay = !!latest && !latest.finishedAt;
  const finished = underWay ? await latestFinishedCheck(user.id) : latest;
  const lessons = page === 1 ? await getProgress(user.id) : new Map();
  const inCourse = lessons.size > 0 ? courseOverview(course.modules, lessons, await hasPremium(user.id)) : null;
  const levels = results.flatMap(({ id, nclc, finishedAt }) => (nclc === null ? [] : [{ id, nclc, finishedAt }]));
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-5 py-10">
      <div className="flex flex-col gap-5">
        <h1 className="text-4xl sm:text-5xl">Your progress</h1>
        {unfinished.length > 0 && (
          <ul className="grid gap-3">
            {unfinished.map((attempt) => (
              <Unfinished key={attempt.id} attempt={attempt} userId={user.id} />
            ))}
          </ul>
        )}
        {inCourse && (
          <section aria-labelledby="course" className="panel grid justify-items-start gap-3 p-5 sm:p-7">
            <h2 id="course" className="text-2xl">
              The course
            </h2>
            <div className="w-full">
              <p className="font-bold">
                {inCourse.done} of {inCourse.total} done
              </p>
              <div aria-hidden="true" className="mt-2 h-2.5 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-spruce" style={{ width: `${(inCourse.done / inCourse.total) * 100}%` }} />
              </div>
            </div>
            <SkillResults modules={inCourse.modules} mocks={mockRows(course.mocks, lessons)} now={new Date()} />
            <Link href="/learn" prefetch={false} className="link">
              See every lesson
            </Link>
          </section>
        )}
        {finished && <CheckSummary check={finished} task={getWritingTask(WRITING_TASK)!} latest={!underWay} />}
        {finished && !underWay && (
          <Link href="/start" className="btn sm:self-start">
            See your next step
          </Link>
        )}
        {underWay && (
          <div className="note grid justify-items-start gap-3">
            <p>
              {finished ? "A new initial test is under way." : "Your initial test is under way."}
              {latest.running &&
                (latest.outOfTime
                  ? ` The time for ${latest.current} is up: your saved answers count.`
                  : ` The clock for ${latest.current} has started and doesn’t wait.`)}
            </p>
            <Link href="/start" className="btn">
              Carry on with the initial test
            </Link>
          </div>
        )}
        {results.length > 0 && page === 1 && !latest && (
          <div className="note grid justify-items-start gap-3">
            <p>There is an initial test too. {initialTest}</p>
            <Link href="/start" className="btn">
              Take the initial test
            </Link>
          </div>
        )}
        {(results.length > 0 || finished) && (
          <section aria-labelledby="listening" className="mt-5 flex flex-col gap-5">
            <h2 id="listening" className="text-2xl sm:text-3xl">
              Listening tests
            </h2>
            {results.length > 0 ? (
              <>
                {page === 1 && levels.length > 1 && <LevelChart results={levels} />}
                <p className="text-muted">
                  Your finished listening tests, newest first. {ESTIMATE} Harder questions count for more, so equal
                  results can have different levels.
                </p>
                <ul className="grid gap-3">
                  {results.map(({ id, correct, answered, total, asText, nclc, finishedAt }) => (
                    <li key={id}>
                      <Link
                        href={`/results/${id}`}
                        prefetch={false} // not a request for every row that comes into view
                        className="panel grid gap-x-4 px-5 py-4 hover:border-spruce hover:bg-soft sm:grid-cols-[1fr_auto] sm:items-center"
                      >
                        <span className="flex flex-wrap items-baseline gap-x-4">
                          <span className="font-display text-2xl font-extrabold">
                            {correct} of {total}
                          </span>
                          <span className="font-bold">
                            {nclc === null ? noLevel({ answered, total, asText })?.label : <Level nclc={nclc} />}
                          </span>
                          {nclc === null && <span className="text-muted">{answered} of {total} answered</span>}
                          <span className="w-full text-sm text-muted">
                            <LocalDate iso={finishedAt} utc={`${formatDate(finishedAt, "UTC")} UTC`} />
                          </span>
                        </span>
                        <span className="font-bold text-spruce underline underline-offset-4">See the result</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {(page > 1 || more) && (
                  <nav aria-label="More results" className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    {page > 1 && <Link href={addressOf(page - 1)} prefetch={false} className="link">Newer results</Link>}
                    <span className="text-muted">Page {page}</span>
                    {more && <Link href={addressOf(page + 1)} prefetch={false} className="link">Older results</Link>}
                  </nav>
                )}
                <RepeatTest />
              </>
            ) : (
              <>
                <p>You haven’t finished one yet. It has 12 questions, then an estimate of your level.</p>
                <Link href="/practice/listening" className="btn btn-quiet sm:self-start">
                  Take the listening test
                </Link>
              </>
            )}
          </section>
        )}
        {!results.length && !finished && (
          <div className="panel flex flex-col gap-4 p-6 sm:p-8">
            <Dial needles={[]} className="mx-auto max-w-64" />
            <p className="font-display text-2xl font-extrabold">You haven’t finished a test yet.</p>
            <p className="text-muted">
              {!underWay && <>Start with the initial test. {initialTest} </>}
              The listening test has 12 questions, then an estimate of your level. Your results are kept here, on every device
              where you sign in.
            </p>
            <div className="flex flex-wrap gap-3">
              {!underWay && (
                <Link href="/start" className="btn">
                  Take the initial test
                </Link>
              )}
              <Link href="/practice/listening" className="btn btn-quiet">
                Take the listening test
              </Link>
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-4 border-t border-line pt-6">
        <p className="break-words">Signed in as {user.email}</p>
        <form action={signOut}>
          <button type="submit" className="btn btn-quiet">
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
