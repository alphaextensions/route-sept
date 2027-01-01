import type { ReactNode } from "react";
import Link from "next/link";
import { DevicesDemo, ExamDemo, ReasonDemo } from "@/components/landing/Demos";
import { Journey } from "@/components/landing/Journey";
import { RoadScene } from "@/components/landing/RoadScene";
import { forest } from "@/components/landing/scene";
import { SAMPLE_ID } from "@/components/landing/sample";
import { SampleQuestion } from "@/components/landing/SampleQuestion";
import { ScoreCompass, type Paper } from "@/components/landing/ScoreCompass";
import { CourseRoute } from "@/components/course/CourseRoute";
import { withFrench } from "@/components/French";
import { Questions } from "@/components/Questions";
import { content } from "@/lib/content";
import { course } from "@/lib/course/content";
import { courseFacts, premiumModules } from "@/lib/course/offer";
import "./landing.css";

const { nclcMinimum } = content;
const { all, hours } = courseFacts;
const mockText = all.mocks > 0 && `With premium there ${all.mocks === 1 ? "is a whole mock exam" : `are ${all.mocks} whole mock exams`} too, against the clock.`;
const papers: Paper[] = [
  { name: "Listening", colour: "var(--listening)", holds: "39 questions in 35 minutes", outOf: 699, minimums: nclcMinimum.listening, example: 470 },
  { name: "Reading", colour: "var(--reading)", holds: "39 questions in 60 minutes", outOf: 699, minimums: nclcMinimum.reading, example: 430 },
  { name: "Writing", colour: "var(--writing)", holds: "3 tasks in 60 minutes", outOf: 20, minimums: nclcMinimum.writing, example: 11 },
  { name: "Speaking", colour: "var(--speaking)", holds: "3 tasks in 12 minutes", outOf: 20, minimums: nclcMinimum.speaking, example: 10 },
];

const sample = content.listening.find(({ id }) => id === SAMPLE_ID)!;
const sampleOrder = [1, 3, 0, 2];

const lastFar = forest({ seed: 61, from: -20, to: 1460, foot: 262, tall: 70, ground: (x) => 214 + Math.sin(x / 170) * 16 });
const lastNear = forest({ seed: 72, from: -20, to: 1460, foot: 262, tall: 120, ground: (x) => 256 + Math.sin(x / 210 + 2) * 12, size: (x) => 0.35 + 0.65 * Math.min(1, Math.abs(x - 720) / 600) });

const facts = ["Listening plays only once", "Lessons read aloud by your device", "Listening and reading explained", "Free, no card needed"];

const inside = [
  {
    title: "Practise under exam rules",
    text: "In listening and reading the clock runs, and in listening each recording plays once, so exam day holds fewer surprises. If your connection drops, your answers are kept.",
    Demo: ExamDemo,
  },
  {
    title: "See why, not just what",
    text: "In listening and reading you get an estimate of your NCLC level, then a reason for every question, with the words that give the answer.",
    Demo: ReasonDemo,
  },
  {
    title: "Pick up your results anywhere",
    text: "Take the test on your laptop and read your mistakes on your phone. You sign in with your email and a password.",
    Demo: DevicesDemo,
  },
];

const questions: [string, ReactNode][] = [
  ["Is my result official?", "No. It’s an estimate to help you prepare. Only the real exam gives an official score, and nobody can promise you one."],
  ["How exact is the initial test?", "It has six questions each for listening and reading, so it gives a rough level, not a verdict. Writing and speaking aren’t scored: you get simple automatic tips, such as the length of your text or how long you spoke. They don’t judge your French."],
  ["What does it cost?", `The initial test, the listening test and the first module of the course are free. Modules ${premiumModules} are premium: for now we give access on request, and nobody pays on this site today.`],
  ["Why do I need to sign in?", "The listening test needs no account, but its result is then not saved. For the initial test and the course you sign in, so your results are saved and you can open them on another device. An account is free: your email and a password. If you forget the password, we email you a link."],
  ["Which exam is this for?", "TCF Canada, the French exam whose four papers are converted into NCLC levels. We write our own practice questions; they aren’t taken from the exam."],
];

export default function Home() {
  return (
    <main className="landing">
      <section className="hero">
        <RoadScene />
        <div className="snow" aria-hidden="true">
          <i />
          <i />
        </div>
        <div className="hero-text">
          <h1>
            Your road toward <span className="whitespace-nowrap text-maple">NCLC 7</span>
          </h1>
          <p className="mt-5 text-xl leading-snug">
            Practise for TCF Canada the way the exam runs: one listen, a moving clock, then the reason behind every listening and reading answer.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/start" className="btn btn-large for-visitor">
              Take the initial test
            </Link>
            <Link href="/today" prefetch={false} className="btn btn-large for-learner">
              Open today’s plan
            </Link>
            <a href="#sample" className="btn btn-quiet btn-large btn-frost">
              Try one question
            </a>
          </div>
          <p className="for-learner mt-4">
            It shows what to do next, and any phrases to review.<br />
            Looking for a result?{" "}
            <Link href="/progress" prefetch={false} className="font-bold underline underline-offset-4">Open your progress</Link>
          </p>
          <p className="for-visitor mt-4">
            Free, four skills, about 25 minutes. It needs a free account.<br />
            No account? <Link href="/practice/listening" className="font-bold underline underline-offset-4">Take the listening test</Link><br />
            Taken it already? <Link href="/progress" className="font-bold underline underline-offset-4">Open your progress</Link>
          </p>
        </div>
        <label className="still">
          <input type="checkbox" />
          <span>Pause the motion</span>
        </label>
      </section>

      <ul className="facts">
        {facts.map((fact) => (
          <li key={fact}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 12.5 4 4 8-9" />
            </svg>
            {fact}
          </li>
        ))}
      </ul>

      <section id="sample" className="band sample-band">
        <div>
          <h2>Try one question now</h2>
          <p className="mt-4 text-lg">
            Press play, then choose. It’s a B1 question from our own practice set, and you don’t need an account.
          </p>
          <p className="mt-3 text-muted">In the listening part each recording plays only once. Here you can listen as often as you like.</p>
        </div>
        <SampleQuestion
          audio={`/${sample.audio}`}
          question={sample.question}
          options={sampleOrder.map((i) => sample.options[i])}
          solution={sampleOrder.indexOf(sample.answer)}
          because={sample.why}
          said={sample.script.map(({ text }) => text).join(" ")}
        />
      </section>

      <section id="inside" className="soft">
        <div className="band">
          <h2 className="max-w-2xl">Built for the exam, kind to the learner</h2>
          <div className="rows">
            {inside.map(({ title, text, Demo }) => (
              <div key={title} className="row">
                <div>
                  <h3>{title}</h3>
                  <p className="mt-4 text-lg">{text}</p>
                </div>
                <Demo />
              </div>
            ))}
          </div>
          <p className="mt-10 text-sm text-muted">The pictures show example results.</p>
        </div>
      </section>

      <section id="scores">
        <div className="band">
          <div className="mb-12 max-w-2xl">
            <h2>Which skill needs you most?</h2>
            <p className="mt-4 text-lg">
              TCF Canada gives four scores, and each has its own NCLC level. Type yours, from a past exam or a practice one, and the
              compass shows where to start.
            </p>
          </div>
          <ScoreCompass levels={nclcMinimum.levels} papers={papers} />
          <p className="mt-12 max-w-2xl text-muted">
            The free initial test covers all four skills. It gives a rough level for listening and reading; writing and speaking get
            tips and aren’t scored. For more practice, there is a listening test and a course for all four skills.
          </p>
        </div>
      </section>

      <section id="how" className="soft">
        <div className="band">
        <h2 className="mb-14 max-w-xl lg:mx-auto lg:mb-20 lg:text-center">From your first test to exam day</h2>
        <Journey />
        </div>
      </section>

      <section id="course">
        <div className="band">
          <div className="mb-12 max-w-2xl">
            <h2>The course, one ability at a time</h2>
            <p className="mt-4 text-lg">
              {all.modules} modules and {all.lessons} lessons, about {hours} hours, from B1 toward NCLC 7. Each lesson explains one ability, lets
              you practise it with instant answers, and ends with a task in the exam’s form.{mockText && ` ${mockText}`}
            </p>
            <p className="mt-3 text-muted">The course was written and cross-checked with AI assistance, and no French teacher has reviewed it yet.</p>
          </div>
          <CourseRoute />
          <ol className="course-modules mt-10">
            {course.modules.map(({ id, title, free }, i) => (
              <li key={id} className="flex items-baseline gap-3 border-t border-line py-3">
                <span className="w-6 shrink-0 font-display font-extrabold text-muted">{i + 1}</span>
                <span className="font-bold">{withFrench(title)}</span>
                {free && <span className="ml-auto text-sm font-bold text-spruce">Free</span>}
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/pricing" className="btn btn-large">
              See every lesson
            </Link>
            <Link href={`/learn/${course.modules[0].lessons[0].id}`} prefetch={false} className="btn btn-quiet btn-large for-visitor">
              Start the first lesson, free
            </Link>
            <Link href="/learn" prefetch={false} className="btn btn-quiet btn-large for-learner">
              Go to the course
            </Link>
          </div>
        </div>
      </section>

      <section id="questions" className="soft">
        <div className="band questions-band">
          <h2>Good to know first</h2>
          <div>
            <Questions items={questions} />
          </div>
        </div>
      </section>

      <section className="last">
        <svg viewBox="0 0 1440 260" preserveAspectRatio="xMinYMax slice" aria-hidden="true">
          <path d={lastFar} fill="#164a52" />
          <path d={lastNear} fill="#061f25" />
        </svg>
        <div className="relative">
          <h2>Four skills, one place to start</h2>
          <Link href="/start" className="btn btn-large btn-snow for-visitor mt-7">
            Take the initial test
          </Link>
          <Link href="/today" prefetch={false} className="btn btn-large btn-snow for-learner mt-7">
            Open today’s plan
          </Link>
        </div>
      </section>
    </main>
  );
}
