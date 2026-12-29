import type { ReactNode } from "react";
import Link from "next/link";
import { Journey } from "@/components/landing/Journey";
import { LevelDial, type Paper } from "@/components/landing/LevelDial";
import { RoadScene } from "@/components/landing/RoadScene";
import { forest } from "@/components/landing/scene";
import { SAMPLE_ID } from "@/components/landing/sample";
import { SampleQuestion } from "@/components/landing/SampleQuestion";
import { content } from "@/lib/content";
import "./landing.css";

const { nclcMinimum } = content;
const papers: Paper[] = [
  { name: "Listening", colour: "var(--listening)", holds: "39 questions in 35 minutes", outOf: 699, minimums: nclcMinimum.listening },
  { name: "Reading", colour: "var(--reading)", holds: "39 questions in 60 minutes", outOf: 699, minimums: nclcMinimum.reading },
  { name: "Writing", colour: "var(--writing)", holds: "3 tasks in 60 minutes", outOf: 20, minimums: nclcMinimum.writing },
  { name: "Speaking", colour: "var(--speaking)", holds: "3 tasks in 12 minutes", outOf: 20, minimums: nclcMinimum.speaking },
];

const sample = content.listening.find(({ id }) => id === SAMPLE_ID)!;
const sampleOrder = [1, 3, 0, 2];

const lastFar = forest({ seed: 61, from: -20, to: 1460, foot: 262, tall: 70, ground: (x) => 214 + Math.sin(x / 170) * 16 });
const lastNear = forest({ seed: 72, from: -20, to: 1460, foot: 262, tall: 120, ground: (x) => 256 + Math.sin(x / 210 + 2) * 12, size: (x) => 0.35 + 0.65 * Math.min(1, Math.abs(x - 720) / 600) });

const questions: [string, ReactNode][] = [
  ["Is my result official?", "No. It’s an estimate to help you prepare. Only the real exam gives an official score, and nobody can promise you one."],
  ["How exact is the listening test?", "Twelve questions give a hint of your level, not a verdict. Harder questions count for more, as they do in the exam."],
  ["What does it cost?", "The listening test is free. We plan a paid course that covers all four papers, and you’ll see its price before you decide anything."],
  ["Why do I need to sign in?", "So your result is saved and you can open it on another device. We email you a link, so there’s no password to remember."],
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
            Your road to <span className="whitespace-nowrap text-maple">NCLC 7</span>
          </h1>
          <p className="mt-5 text-xl leading-snug">
            Practise for TCF Canada the way the exam runs: one listen, a moving clock, then the reason behind every answer.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/practice/listening" className="btn btn-large">
              Take the listening test
            </Link>
            <a href="#sample" className="btn btn-quiet btn-large btn-frost">
              Try one question
            </a>
          </div>
          <p className="mt-4">
            Free, 12 questions, about 11 minutes.<br />
            Taken it already? <Link href="/progress" className="font-bold underline underline-offset-4">Open your progress</Link>
          </p>
        </div>
        <label className="still">
          <input type="checkbox" />
          <span>Pause the motion</span>
        </label>
      </section>

      <section id="sample" className="band sample-band">
        <div>
          <h2>Try one question now</h2>
          <p className="mt-4 text-lg">
            Press play, then choose. It’s a B1 question from our own practice set, and you don’t need an account.
          </p>
          <p className="mt-3 text-muted">In the test each recording plays only once. Here you can listen as often as you like.</p>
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

      <section className="soft">
        <div className="band">
          <div className="mb-12 max-w-2xl">
            <h2>Four papers, four scores to reach</h2>
            <p className="mt-4 text-lg">Move the needle to a level and see the lowest TCF Canada score that counts for it in each skill.</p>
          </div>
          <LevelDial levels={nclcMinimum.levels} papers={papers} />
          <p className="mt-12 text-muted">You can practise listening today. Reading, writing and speaking are being built.</p>
        </div>
      </section>

      <section className="band">
        <h2 className="mb-14 max-w-xl lg:mx-auto lg:mb-20 lg:text-center">From your first test to exam day</h2>
        <Journey />
      </section>

      <section className="band questions-band">
        <h2>Good to know first</h2>
        <div>
          {questions.map(([question, reply]) => (
            <details key={question} className="question">
              <summary>
                {question}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 5v14" className="question-open" />
                  <path d="M5 12h14" />
                </svg>
              </summary>
              <p>{reply}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="last">
        <svg viewBox="0 0 1440 260" preserveAspectRatio="xMinYMax slice" aria-hidden="true">
          <path d={lastFar} fill="#164a52" />
          <path d={lastNear} fill="#061f25" />
        </svg>
        <div className="relative">
          <h2>Twelve questions to find your start</h2>
          <Link href="/practice/listening" className="btn btn-large btn-snow mt-7">
            Take the listening test
          </Link>
        </div>
      </section>
    </main>
  );
}
