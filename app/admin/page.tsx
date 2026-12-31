import type { Metadata } from "next";
import Link from "next/link";
import { withFrench } from "@/components/French";
import { count } from "@/components/admin/parts";
import { lessonName, lessonPath } from "@/lib/admin/lessons";
import { getOverview, lessonResults } from "@/lib/admin/service";
import { requireStaff } from "@/lib/admin/staff";
import { lessonOrder } from "@/lib/course/content";

export const metadata: Metadata = { title: "Overview · Staff · Route Sept" };

const SHOWN = 8;

export default async function OverviewPage() {
  await requireStaff();
  const [numbers, results] = await Promise.all([getOverview(), lessonResults()]);
  const waiting = [
    { href: "/admin/requests", open: numbers.openRequests, text: `${count(numbers.openRequests, "request")} for access waiting` },
    { href: "/admin/reports", open: numbers.openReports, text: count(numbers.openReports, "open problem report") },
  ];
  const figures: [name: string, value: number][] = [
    ["Learners", numbers.learners],
    ["New in the last 7 days", numbers.newLearners],
    ["Active in the last 7 days", numbers.active],
    ["With premium now", numbers.premium],
    ["Lessons finished in the last 7 days", numbers.lessonsFinished],
    ["Initial tests finished, in total", numbers.testsFinished],
  ];
  const stops = lessonOrder
    .flatMap((id) => {
      const result = results.get(id);
      return result && result.started > result.finished ? [{ id, started: result.started, stopped: result.started - result.finished }] : [];
    })
    .sort((a, b) => b.stopped - a.stopped)
    .slice(0, SHOWN);
  const most = stops[0]?.stopped;
  return (
    <main className="flex flex-col gap-10">
      <h1 className="text-3xl sm:text-4xl">Overview</h1>
      <section aria-labelledby="waiting" className="grid gap-3">
        <h2 id="waiting">Waiting for you</h2>
        {waiting.every(({ open }) => open === 0) ? (
          <p>Nothing. Every request is answered and every report resolved.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {waiting.map(({ href, open, text }) => (
              <li key={href}>
                <Link href={href} prefetch={false} className={`panel flex min-h-16 items-center px-5 py-3 font-bold hover:bg-soft ${open ? "text-spruce underline underline-offset-4" : "text-muted"}`}>
                  {text}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="figures" className="grid gap-3">
        <h2 id="figures">Learners</h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-3">
          {figures.map(([name, value]) => (
            <div key={name} className="flex flex-col-reverse justify-end border-t-2 border-line pt-3">
              <dt className="text-muted">{name}</dt>
              <dd className="font-display text-3xl font-extrabold">{value.toLocaleString("en-CA")}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted">
          A learner is anyone who has signed in, staff included. Active means signed in, or worked on a lesson, a review or a test.
        </p>
      </section>
      <section aria-labelledby="stops" className="grid gap-3">
        <h2 id="stops">Where learners stop</h2>
        {stops.length === 0 ? (
          <p>{results.size === 0 ? "Nobody has started a lesson yet." : "Everyone has finished every lesson they started."}</p>
        ) : (
          <>
            <p className="max-w-3xl text-muted">
              The lessons that most learners have started and not finished. Those who are in the middle of one today count too.
            </p>
            {/* The chart is the table itself: each number has its bar, all from zero and on one scale. */}
            <table className="w-full text-left">
              <thead className="text-sm text-muted">
                <tr>
                  <th scope="col" className="w-2/5 py-2 pr-4 font-normal">
                    Lesson
                  </th>
                  <th scope="col" className="py-2 font-normal">
                    Learners who started and haven’t finished
                  </th>
                </tr>
              </thead>
              <tbody>
                {stops.map(({ id, started, stopped }) => (
                  <tr key={id} className="border-t-2 border-line">
                    <th scope="row" className="py-1 pr-4 font-normal">
                      <Link href={lessonPath(id)} prefetch={false} className="link">
                        <span>{withFrench(lessonName(id))}</span>
                      </Link>
                    </th>
                    <td className="py-1">
                      <span className="block">
                        <strong>{stopped.toLocaleString("en-CA")}</strong> <span className="text-sm text-muted">of {started.toLocaleString("en-CA")}</span>
                      </span>
                      <span aria-hidden="true" className="mt-1 block h-2.5 rounded-r-full bg-spruce" style={{ width: `${(stopped / most) * 100}%` }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </main>
  );
}
