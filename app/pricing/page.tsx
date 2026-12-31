import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CourseRoute } from "@/components/course/CourseRoute";
import { ModulePanel } from "@/components/course/ModulePanel";
import { PremiumDay, SIGN_IN_TO_ASK } from "@/components/course/RequestStatus";
import { TryLesson } from "@/components/course/TryLesson";
import { Upgrade } from "@/components/course/Upgrade";
import { unbroken, withFrench } from "@/components/French";
import { Questions } from "@/components/Questions";
import { getSettings } from "@/lib/account/service";
import { verifiedUser } from "@/lib/auth";
import { course } from "@/lib/course/content";
import { courseFacts, durationText, exampleDay, premiumModules, sampleLesson } from "@/lib/course/offer";
import { COURSE_PRICE } from "@/lib/course/price";
import { getAccess, type Access } from "@/lib/course/requests";
import { nearDays, REVIEW_DAYS } from "@/lib/course/review";

export const metadata: Metadata = {
  title: "The course, free and premium · Route Sept",
  description: "Every module and lesson of the course for TCF Canada, what is free, and how to ask for premium access.",
};

const { all, free, hours } = courseFacts;
const firstLesson = `/learn/${course.modules[0].lessons[0].id}`;
const weeks = Math.ceil(all.minutes / 30 / 7);

/** What a learner gets, without and with premium. */
const comparison: [what: string, free: string, premium: string][] = [
  ["Initial test in four skills", "Yes", "Yes"],
  ["Listening test, with a reason for every answer", "Yes", "Yes"],
  ["Lessons", String(free.lessons), String(all.lessons)],
  ["Checkpoints", String(free.checkpoints), String(all.checkpoints)],
  ["Writing tasks with a model answer", String(free.writing), String(all.writing)],
  ["Speaking tasks with a sample answer", String(free.speaking), String(all.speaking)],
  ["Mock exams: four papers each, against the clock", String(free.mocks), String(all.mocks)],
  ["Phrases for spaced review", String(free.phrases), String(all.phrases)],
  ["Daily page and progress", "Yes", "Yes"],
];

const honest: [title: string, text: string][] = [
  [
    "It prepares you. It can’t promise a score.",
    "The lessons teach what the exam asks and let you practise it. Your result is decided on the day, by the real exam.",
  ],
  [
    "Your own device reads the lessons aloud.",
    "You hear the French voice of your phone or computer, not recorded actors. If it has none, you get the text to read instead.",
  ],
  [
    "Your writing gets tips, not a mark.",
    "You see automatic tips, a checklist and a model answer to compare with. No teacher reads or marks your text.",
  ],
  [
    "Your voice stays with you.",
    "You record yourself on your device, listen back and compare with a sample answer. Nothing is sent, and nothing is marked.",
  ],
  [
    "It was written with AI, and no teacher has reviewed it yet.",
    "The course was written and cross-checked with AI assistance. If something looks wrong, every step has a link to report it.",
  ],
];

const questions: [string, ReactNode][] = [
  [
    "How long does the course take?",
    `The lessons and checkpoints take about ${hours} hours. At 30 minutes a day that is about ${weeks} weeks, plus a few minutes for reviews. You can stop at any step and carry on later, and you don’t have to take every module.`,
  ],
  [
    "What level do I need?",
    <>
      About B1: you can handle everyday situations in French and follow a simple conversation. The explanations are in English. If you
      aren’t sure,{" "}
      <Link href="/start" prefetch={false} className="font-bold text-spruce underline underline-offset-4">
        the initial test
      </Link>{" "}
      gives you a rough idea in about 25 minutes, free.
    </>,
  ],
  [
    "Does it work on a phone?",
    "Yes, in the browser of a phone, a tablet or a computer, with nothing to install. You can start a lesson on one and finish it on another. For speaking tasks you need a microphone, and you can skip them.",
  ],
  [
    "What happens to my data?",
    "We keep your email, your exam date and daily minutes if you give them, your answers and results, how far you are in each lesson, the texts you write, the phrases you review and when they come back, and what you send us, such as a request for access or a problem report. Your recordings never leave your device: from the speaking part of the initial test we keep only how long you spoke and how often you paused. On your account page you can download your work or delete your account, and it says which few records stay.",
  ],
  [
    "How do I get premium access?",
    "Sign in and send the short form on this page. A person reads it and answers yes or no, and you find the answer here and on your account page. There is no automatic access.",
  ],
  [
    "Do I pay anything now?",
    "No. You can’t pay on this site today, and asking for access doesn’t commit you to anything. We don’t ask for a card.",
  ],
];

/** A part of the page: on a wide screen its title stands beside it. */
function Part({ id, title, intro, children }: { id: string; title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-7 lg:grid-cols-[2fr_3fr] lg:gap-16">
      <div className="lg:sticky lg:top-8 lg:self-start">
        <h2 id={id} className="text-3xl sm:text-4xl">
          {title}
        </h2>
        {intro && <div className="mt-4 grid gap-3 text-lg">{intro}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export default async function PricingPage() {
  const user = await verifiedUser();
  const learner = user && (await Promise.all([getAccess(user.id), getSettings(user.id)]));
  const access = learner?.[0] ?? null;
  const testDate = learner?.[1].testDate ?? null;
  const canAsk = askable(access);
  return (
    <main className="w-full flex-1">
      <div className="mx-auto grid max-w-[70rem] gap-10 px-5 pt-10 pb-16 sm:pt-16">
        <div>
          <h1 className="max-w-3xl text-4xl sm:text-6xl">See the whole course before you decide</h1>
          <p className="mt-5 max-w-2xl text-xl">
            {all.lessons} lessons and {all.checkpoints} checkpoints for TCF Canada, about {hours} hours of work, for learners at about B1
            who are aiming for <strong className="whitespace-nowrap text-maple">NCLC 7</strong>. The first module is free.
          </p>
          <WayIn access={access} />
        </div>
        <section aria-labelledby="time">
          <h2 id="time" className="mb-4 text-xl">
            Where the {hours} hours go
          </h2>
          <CourseRoute />
        </section>
      </div>

      <div className="mx-auto grid max-w-[70rem] gap-20 px-5 pb-20 lg:gap-28 lg:pb-28">
        <Part
          id="outline"
          title="Every module, every lesson"
          intro={
            <p>
              Each lesson teaches one ability: a short explanation, practice with instant answers, then a task in the exam’s form. A
              checkpoint ends each module.
            </p>
          }
        >
          <ol className="grid gap-4">
            {course.modules.map((module, i) => (
              <li key={module.id}>
                <ModulePanel module={module} number={i + 1} open={i === 0} status={module.free ? "Free" : "Premium"} heading="h3">
                  <ul className="grid gap-3.5 pt-1">
                    {module.lessons.map(({ id, kind, title, goal, minutes }) => (
                      <li key={id}>
                        <p className="font-bold">{withFrench(title)}</p>
                        <p>{kind === "checkpoint" ? "Questions on everything in this module." : withFrench(goal)}</p>
                        <p className="text-sm text-muted">{durationText(minutes!)}</p>
                      </li>
                    ))}
                  </ul>
                </ModulePanel>
              </li>
            ))}
          </ol>
        </Part>

        <Part
          id="try"
          title="Try a piece of a lesson"
          intro={
            <>
              <p>
                These are two real steps from “{withFrench(sampleLesson.title)}”, in the first module: an explanation, then a question about it.
              </p>
              <p className="text-muted">You don’t need an account, and nothing you choose here is saved.</p>
            </>
          }
        >
          <TryLesson
            teach={sampleLesson.steps.teach}
            choice={sampleLesson.steps.choice}
            lesson={{ id: sampleLesson.id, title: sampleLesson.title, total: sampleLesson.total }}
          />
        </Part>

        <Part
          id="days"
          title="Each day has a plan"
          intro={
            <p>
              Your daily page puts the phrases to review first, then your next lesson. Give it your exam date and it works out how many
              lessons a week you need.
            </p>
          }
        >
          <div className="grid gap-10">
            <div>
              <h3 className="font-display text-xl font-extrabold">For example, the day after your first lesson</h3>
              <ol className="panel mt-3 divide-y-2 divide-line">
                {[
                  [`Review ${exampleDay.phrases} phrases`, exampleDay.reviewMinutes],
                  [exampleDay.lesson.title, exampleDay.lesson.minutes],
                ].map(([what, minutes]) => (
                  <li key={what} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-5 py-3.5">
                    <span className="font-bold">{withFrench(String(what))}</span>
                    <span className="text-muted">About {minutes} minutes</span>
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <h3 className="font-display text-xl font-extrabold">Phrases come back, at longer and longer gaps</h3>
              <p className="mt-2">
                Each lesson leaves you with phrases such as{" "}
                <strong lang="fr">{unbroken(exampleDay.phrase.fr)}</strong> You type each one from memory. Know it, and the
                gap grows, up to {REVIEW_DAYS.at(-1)} days. Miss it, and it starts again from tomorrow.
              </p>
              <ReviewLine />
            </div>
          </div>
        </Part>

        <section aria-labelledby="compare" className="grid gap-7">
          <div className="max-w-2xl">
            <h2 id="compare" className="text-3xl sm:text-4xl">
              Free and premium
            </h2>
            <p className="mt-4 text-lg">Start free and stay as long as you like. Premium opens modules {premiumModules}.</p>
          </div>
          <Comparison />
          <div className="note max-w-2xl px-5 py-4">
            <p className="font-bold">{COURSE_PRICE || "Premium has no price yet"}</p>
            <p className="mt-1">
              In this early period we give access on request. You can’t pay on this site today, and nothing is charged.
            </p>
          </div>
        </section>
      </div>

      <section aria-labelledby="honest" className="bg-soft">
        <div className="mx-auto max-w-[70rem] px-5 py-16 lg:py-24">
          <h2 id="honest" className="text-3xl sm:text-4xl">
            What this course is and isn’t
          </h2>
          <p className="mt-4 max-w-2xl text-lg">It is a course for studying on your own, at your own pace. A few things are good to know first.</p>
          <dl className="mt-8 grid gap-x-16 gap-y-7 md:grid-cols-2">
            {honest.map(([title, text]) => (
              <div key={title}>
                <dt className="font-display text-lg leading-snug font-extrabold">{title}</dt>
                <dd className="mt-1.5">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="mx-auto grid max-w-[70rem] gap-20 px-5 py-16 lg:gap-28 lg:py-28">
        <div id="access" className="scroll-mt-6">
          <Part
            id="ask"
            title={canAsk ? "Ask for premium access" : access?.state === "waiting" || access?.state === "declined" ? "Your request for premium" : "Your premium access"}
            intro={
              canAsk && (
                <p>
                  Send a short request. A person reads it and answers yes or no, and you find the answer here and on your account page.
                  There is no automatic access.
                </p>
              )
            }
          >
            {user && access ? (
              <Upgrade learner={user.id} access={access} testDate={testDate && testDate >= nearDays()[0] ? testDate : null} />
            ) : (
              <div className="panel grid justify-items-start gap-4 p-6 sm:p-8">
                <h3 className="font-display text-2xl font-extrabold">Sign in to send a request</h3>
                <p>We email you a link, so there is no password. It also makes your free account, and it brings you back to this form.</p>
                <Link href={SIGN_IN_TO_ASK} prefetch={false} className="btn max-sm:w-full">
                  Sign in and ask
                </Link>
              </div>
            )}
          </Part>
        </div>

        <Part id="questions" title="Questions people ask" intro={null}>
          <Questions items={questions} />
        </Part>
      </div>
    </main>
  );
}

/** Whether a request can be sent now, by a visitor once they have signed in. */
const askable = (access: Access | null) => !access || ("askFrom" in access && !access.askFrom);

/** The first thing to do on this page, which depends on who is reading. */
function WayIn({ access }: { access: Access | null }) {
  if (access?.state === "premium") {
    return (
      <div className="mt-7 grid justify-items-start gap-4">
        <p className="note">
          You have premium until <PremiumDay iso={access.until} />, so all of this is open to you.
        </p>
        <Link href="/learn" prefetch={false} className="btn max-sm:w-full">
          Go to the course
        </Link>
      </div>
    );
  }
  return (
    <div className="mt-7 grid gap-3">
      <div className="flex flex-wrap gap-3">
        <Link href={access ? "/learn" : firstLesson} prefetch={false} className="btn max-sm:w-full">
          {access ? "Go to the free module" : "Start the first lesson, free"}
        </Link>
        <a href="#access" className="btn btn-quiet max-sm:w-full">
          {askable(access) ? "Ask for premium access" : "See your request"}
        </a>
      </div>
      {!access && (
        <p>
          You sign in with your email, and no card is needed. Or find your level first with{" "}
          <Link href="/start" prefetch={false} className="font-bold text-spruce underline underline-offset-4">
            the initial test
          </Link>{" "}
          or{" "}
          <Link href="/practice/listening" prefetch={false} className="font-bold text-spruce underline underline-offset-4">
            the listening test
          </Link>
          , both free.
        </p>
      )}
    </div>
  );
}

/** The days on which a phrase comes back, from the plan that the review itself uses. */
function ReviewLine() {
  return (
    <ol aria-label="When a phrase you know comes back" className="mt-5 grid grid-cols-5">
      {REVIEW_DAYS.map((days, i) => (
        <li key={days} className="relative grid justify-items-center gap-2 text-center">
          {i > 0 && <span aria-hidden="true" className="absolute top-[0.6rem] right-1/2 h-1 w-full bg-line" />}
          <span aria-hidden="true" className="relative z-1 size-6 rounded-full border-4 border-background bg-spruce" />
          <span className="text-sm font-bold sm:text-base">
            {i > 0 && "+"}
            {days} {days === 1 ? "day" : "days"}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Comparison() {
  const cell = "px-3 py-3.5 text-center sm:px-6";
  return (
    <div className="panel overflow-hidden">
      <table className="w-full border-collapse">
        <caption className="sr-only">What you get free and with premium</caption>
        <thead>
          <tr className="border-b-2 border-line font-display">
            <th scope="col" className="px-4 py-4 text-left sm:px-6">
              <span className="sr-only">What you get</span>
            </th>
            <th scope="col" className={`${cell} w-20 sm:w-40`}>
              Free
            </th>
            <th scope="col" className={`${cell} w-24 bg-soft sm:w-40`}>
              Premium
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {comparison.map(([what, without, withPremium]) => (
            <tr key={what}>
              <th scope="row" className="px-4 py-3.5 text-left font-normal sm:px-6">
                {what}
              </th>
              <td className={cell}>{without}</td>
              <td className={`${cell} bg-soft font-bold`}>{withPremium}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
