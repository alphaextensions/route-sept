"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode, useState } from "react";
import { withFrench } from "@/components/French";
import { daysFor, planDay, type DayItem, type DayLesson } from "@/lib/course/day";
import { modulesText } from "@/lib/course/focus";
import { paceText } from "@/lib/course/pace";
import { dueAfter, nextBack, phrases } from "@/lib/course/review";
import { USUAL_DAILY_MINUTES } from "@/lib/course/plan";
import { REVIEW_SESSION } from "@/lib/course/limits";
import { minutesText } from "@/lib/course/time";
import { neededToPass } from "@/lib/course/result";
import type { TodayData } from "@/lib/course/today";
import { mistakesText } from "@/lib/course/weak-spots";
import { formatDay } from "@/lib/format-date";
import { LeaveOut } from "./LeaveOut";
import { dayOf, useLocalDay } from "./use-local-day";

/**
 * The daily page. The server prepares it for each day that it can be for the learner; the browser knows which one it is.
 * `children`: what goes above the plan.
 */
export function TodayView({ data, children }: { data: TodayData; children: ReactNode }) {
  const router = useRouter();
  const day = useLocalDay(Object.keys(data.plans), data.serverDay);
  useEffect(() => {
    // Back from another tab, or the next morning: things may have changed since.
    const onReturn = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [router]);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 py-10">
      {day === null ? (
        <>
          <h1 className="text-4xl sm:text-5xl">Today</h1>
          <p className="text-muted">Getting your day ready…</p>
          <noscript>
            <DayPlan data={data} day={data.serverDay} />
          </noscript>
        </>
      ) : (
        <>
          <div>
            <h1 className="text-4xl sm:text-5xl">Today</h1>
            <p className="mt-2 text-lg text-muted">{new Intl.DateTimeFormat("en-CA", { dateStyle: "full", timeZone: "UTC" }).format(new Date(day))}</p>
          </div>
          {children}
          <DayPlan data={data} day={day} />
        </>
      )}
    </main>
  );
}

const about = (minutes: number) => `About ${minutesText(minutes)}`;
const titleOf = ({ kind, title, moduleTitle }: DayLesson) => (kind === "checkpoint" ? `Checkpoint: ${moduleTitle}` : title);

/** Fifteen at a time, however many the day has. */
const sittings = (count: number) =>
  count > REVIEW_SESSION
    ? `They come ${REVIEW_SESSION} at a time, so take a break between when you like.`
    : "Recalling them now is what makes them stay.";

/** What an item says, large at the top of the page or as a row below it. */
function describe(item: DayItem, data: TodayData, waiting: number) {
  if (item.kind === "test") {
    return {
      href: "/start",
      title: data.test === "begun" ? "Finish the initial test" : "Find your starting point",
      text: "The initial test covers all four skills. It shows where you stand and which skill needs you most.",
      time: data.test === "begun" ? "Your answers are kept" : "About 25 minutes",
      button: data.test === "begun" ? "Carry on with the initial test" : "Take the initial test",
    };
  }
  if (item.kind === "review") {
    return {
      href: "/review",
      title: `Review ${phrases(item.count)}`,
      text: waiting > item.count
        ? `${waiting} are waiting, and ${item.count} are enough for today. ${sittings(item.count)}`
        : `From lessons you have finished. ${sittings(item.count)}`,
      time: about(item.minutes),
      button: "Start the review",
    };
  }
  const { lesson } = item;
  const days = daysFor(lesson.minutes, data.dailyMinutes);
  return {
    href: `/learn/${lesson.id}`,
    title: titleOf(lesson),
    text: lesson.goal,
    time: `${about(lesson.minutes)}${lesson.state === "begun" ? " left" : ""}${days > 1 ? `: ${days} days at ${data.dailyMinutes ?? USUAL_DAILY_MINUTES} minutes a day. Stop when you like, it keeps your place` : ""}`,
    button: { begun: "Continue the lesson", new: "Start the lesson", failed: "Take it again" }[lesson.state].replace("lesson", lesson.kind),
  };
}

function Lead({ label, title, children }: { label: string; title: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby="first" className="panel grid justify-items-start gap-3 p-6 sm:p-8">
      <p className="font-bold text-muted">{label}</p>
      <h2 id="first" className="text-2xl sm:text-3xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

function DayPlan({ data, day }: { data: TodayData; day: string }) {
  const plan = data.plans[day];
  const finished = data.finished.filter(({ doneAt }) => dayOf(doneAt, Object.keys(data.plans)) === day);
  const [tried, done] = [finished.filter(({ failed }) => failed), finished.filter(({ failed }) => !failed)];
  const days = Object.keys(data.plans);
  const reviewed = data.answered.filter((at) => dayOf(at, days) === day).length;
  const { items, minutes, enough, more, waiting } = planDay({
    reviewed,
    due: plan.reviews,
    testFirst: data.testFirst,
    lessons: plan.lessons,
    dailyMinutes: data.dailyMinutes,
    minutesDone: finished.reduce((sum, lesson) => sum + lesson.minutes, 0),
  });
  const [first, ...rest] = items.map((item) => ({ item, ...describe(item, data, plan.reviews) }));
  // Once there, it stays until the page is loaded again, or it would go at the moment that the last module is put back.
  const [choosing, setChoosing] = useState(false);
  if (!choosing && (data.modulesLeft.some(({ out }) => out) || (plan.pace === "tight" && data.modulesLeft.length > 1))) setChoosing(true);
  const next = dueAfter(data.dueDays, day);
  const comeBack = next && `${nextBack(next, day)}.`;
  const nothingOpen = !plan.lessons.length;
  const onlyLocked = nothingOpen && plan.lockedLeft > 0;
  return (
    <>
      {first ? (
        <Lead label={first.item.kind === "lesson" && first.item.lesson.state === "begun" ? "Carry on where you stopped" : rest.length ? "First" : "For today"} title={withFrench(first.title)}>
          <p className="text-lg">{withFrench(first.text)}</p>
          <p className="text-muted">{first.time}</p>
          <Link href={first.href} prefetch={false} className="btn mt-1 max-sm:w-full">
            {first.button}
          </Link>
        </Lead>
      ) : enough ? (
        <Lead label="Well done" title="That is enough for today">
          <p className="text-lg">The rest can wait until tomorrow. {comeBack}</p>
        </Lead>
      ) : null}

      {nothingOpen && !onlyLocked && (
        <section aria-labelledby="finished" className="panel grid justify-items-start gap-3 p-6 sm:p-8">
          <p className="font-bold text-muted">Well done</p>
          <h2 id="finished" className="text-2xl sm:text-3xl">
            You have finished the course
          </h2>
          <p className="text-lg">
            Every lesson and every checkpoint is behind you, and the work was yours. Now keep it fresh: a few minutes of review whenever
            phrases come back, and any lesson again when you want it. {comeBack}
          </p>
          {data.test === null && <p className="text-lg">The initial test, taken again, shows which skill to give your time to now.</p>}
          <div className="mt-1 flex flex-wrap gap-3 max-sm:w-full">
            {data.test === null && (
              <Link href="/start" prefetch={false} className={`btn max-sm:w-full ${first ? "btn-quiet" : ""}`}>
                Take the initial test again
              </Link>
            )}
            <Link href="/progress" prefetch={false} className="btn btn-quiet max-sm:w-full">
              See my progress
            </Link>
          </div>
        </section>
      )}

      {waiting > 0 && (
        <p>
          You have reviewed {phrases(reviewed)} today, and that is plenty. {waiting === 1 ? "1 more is" : `${waiting} more are`} waiting and can stay until tomorrow, or{" "}
          <Link href="/review" prefetch={false} className="font-bold text-spruce underline underline-offset-4">
            do a few more now
          </Link>
          .
        </p>
      )}

      {rest.length > 0 && (
        <section aria-labelledby="then" className="grid gap-3">
          <div>
            <h2 id="then" className="text-2xl">
              Then
            </h2>
            {!data.testFirst && (
              <p className="mt-1 text-muted">
                {about(minutes)} for everything today.
                {data.dailyMinutes !== null && minutes > data.dailyMinutes && ` You planned ${data.dailyMinutes}: stop when you like, a lesson keeps your place.`}
              </p>
            )}
          </div>
          <Rows rows={rest} />
        </section>
      )}

      {plan.mock && (
        <section aria-labelledby="mock" className="grid gap-3">
          <div>
            <h2 id="mock" className="text-2xl">
              A whole practice exam
            </h2>
            <p className="mt-1 text-muted">Four papers against the clock, one at a time if you like. For a day when you have an hour in one piece.</p>
          </div>
          <Rows rows={[{ href: `/learn/${plan.mock.id}`, title: plan.mock.title, time: `${plan.mock.done} of ${plan.mock.total} papers done` }]} />
        </section>
      )}

      {data.weakSpots > 0 && (
        <section aria-labelledby="weak-spots" className="grid gap-3">
          <div>
            <h2 id="weak-spots" className="text-2xl">
              Your weak spots
            </h2>
            <p className="mt-1 text-muted">Short drills made from the questions you got wrong in your mock exams. Up to 10 at a time, without a clock.</p>
          </div>
          <Rows rows={[{ href: "/practice/weak-spots", title: "Practise your weak spots", time: `${mistakesText(data.weakSpots)} to practise` }]} />
        </section>
      )}

      {data.focus && <Focus focus={data.focus} />}

      {data.skipped.length > 0 && (
        <section aria-labelledby="skipped" className="grid gap-3">
          <div>
            <h2 id="skipped" className="text-2xl">
              Tasks to finish
            </h2>
            <p className="mt-1 text-muted">You skipped these, or your text was shorter than asked. Writing and speaking are half of the exam: take one when you have the time and a quiet place.</p>
          </div>
          <Rows
            rows={data.skipped.slice(0, MOST_SKIPPED).map(({ id, title, count }) => ({ href: `/learn/${id}`, title, time: count === 1 ? "1 task" : `${count} tasks` }))}
          />
          {data.skipped.length > MOST_SKIPPED && <p className="text-muted">The course page shows the others.</p>}
        </section>
      )}

      {more && (
        <section aria-labelledby="more" className="grid gap-3">
          <h2 id="more" className="text-2xl">
            If you want more
          </h2>
          <Rows rows={[describe({ kind: "lesson", lesson: more }, data, 0)]} />
        </section>
      )}

      {onlyLocked && (
        <section aria-labelledby="premium" className="note grid justify-items-start gap-2 p-5">
          <h2 id="premium">You have finished every lesson that is open to you</h2>
          <p>
            {plan.lockedLeft === 1 ? "One more lesson is" : `The other ${plan.lockedLeft} lessons are`} part of premium. {comeBack ?? "Your phrases stay yours to review."}
          </p>
          <Link href="/pricing" prefetch={false} className="btn mt-1 max-sm:w-full">
            See what premium adds
          </Link>
        </section>
      )}

      {tried.length > 0 && (
        <section aria-labelledby="tried" className="grid gap-3">
          <h2 id="tried" className="text-2xl">
            Tried today
          </h2>
          <ul className="grid gap-2">
            {tried.map(({ title, failed }) => (
              <li key={title}>
                <strong>{withFrench(title)}</strong>: {failed!.firstRight} of {failed!.marked} right first time, and {neededToPass(failed!.marked)} pass. Look at its
                lessons again, then take it once more.
              </li>
            ))}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <section aria-labelledby="done" className="grid gap-3">
          <h2 id="done" className="text-2xl">
            Done today
          </h2>
          <ul className="grid gap-2">
            {done.map(({ title }) => (
              <li key={title} className="flex items-center gap-3">
                <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-spruce text-on-spruce">
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 5 5 9-11" />
                  </svg>
                </span>
                {withFrench(title)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="exam" className="grid justify-items-start gap-1 border-t-2 border-line pt-6">
        <h2 id="exam" className="text-2xl">
          Your exam
        </h2>
        <p className="mt-1 text-lg">{paceText(plan, data.testDate, data.dailyMinutes)}</p>
        {data.testDate !== null && plan.daysLeft !== null && plan.daysLeft > 0 && (
          <p className="text-muted">Exam day: {formatDay(data.testDate, "UTC")}. This is about time only, not a forecast of your result.</p>
        )}
        <Link href="/account" prefetch={false} className="link">
          {data.testDate === null ? "Add my exam date" : "Change the date or my daily minutes"}
        </Link>
        {choosing && data.modulesLeft.length > 0 && (
          <LeaveOut learner={data.userId} modules={data.modulesLeft} plan={plan} dailyMinutes={data.dailyMinutes} />
        )}
        {data.test && !data.testFirst && (
          <p className="mt-3">
            {data.test === "begun" ? "Your initial test is still open. " : "You haven’t taken the initial test yet. It shows which skill needs you most. "}
            <Link href="/start" prefetch={false} className="font-bold text-spruce underline underline-offset-4">
              {data.test === "begun" ? "Carry on with the initial test" : "Take the initial test"}
            </Link>
          </p>
        )}
      </section>
    </>
  );
}

const MOST_SKIPPED = 3;

/** What the initial test says about the way through the course. */
function Focus({ focus: { skill, modules, next, later } }: { focus: NonNullable<TodayData["focus"]> }) {
  const locked = modules.filter(({ locked }) => locked).length;
  return (
    <section aria-labelledby="focus" className="note grid gap-1">
      <h2 id="focus" className="font-bold">
        Give {skill} more of your time
      </h2>
      <p>
        It came out lowest in your initial test. In the course, {modulesText(modules.map(({ number }) => number))} {modules.length === 1 ? "teaches" : "teach"} it.{" "}
        {next
          ? `So your plan goes to module ${modules[0].number} now, then back to the usual order.`
          : locked === modules.length
            ? `${locked === 1 ? "It is" : "They are"} part of premium.`
            : later && `Everyone starts with module 1; after it, your plan goes to module ${modules[0].number}.`}
      </p>
    </section>
  );
}

function Rows({ rows }: { rows: { href: string; title: string; time: string }[] }) {
  return (
    <ol className="panel divide-y-2 divide-line">
      {rows.map(({ href, title, time }) => (
        <li key={href}>
          <Link
            href={href}
            prefetch={false}
            className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-5 py-3.5 hover:bg-soft"
          >
            <span className="font-bold text-spruce underline underline-offset-4">{withFrench(title)}</span>
            <span className="text-muted">{time}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
