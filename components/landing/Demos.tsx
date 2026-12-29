import { Dial } from "@/components/Dial";
import { withFrench } from "@/components/French";

// Small pictures of the real screens, with made-up results. The text beside each one says the same.

const outcomes = [1, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 0];
const wave = [30, 62, 88, 54, 96, 70, 40, 82, 58, 92, 36, 74, 100, 64, 46, 84, 68, 34, 78, 56, 90, 48, 66, 30];

export function ExamDemo() {
  return (
    <div className="demo demo-listening" aria-hidden="true">
      <div className="demo-card">
        <div className="flex items-center justify-between font-bold">
          <span>Question 3 of 12</span>
          <span className="demo-clock">8:42</span>
        </div>
        <div className="demo-track">
          <i />
        </div>
        <div className="demo-wave">
          {wave.map((height, i) => (
            <span key={i} style={{ height: `${height}%` }} />
          ))}
        </div>
        <p className="text-center font-bold">Listen. It plays only once.</p>
      </div>
    </div>
  );
}

export function ReasonDemo() {
  return (
    <div className="demo demo-reading" aria-hidden="true">
      <div className="demo-card">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="font-display text-4xl font-black whitespace-nowrap">7 of 12</p>
            <p className="font-bold whitespace-nowrap">
              Roughly <span className="text-maple">NCLC 7</span>
            </p>
          </div>
          <Dial needles={[{ name: "Listening", level: 7, colour: "var(--listening)" }]} className="w-24 sm:w-32" />
        </div>
        <div className="demo-dots">
          {outcomes.map((right, i) => (
            <span key={i} data-right={right === 1}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                <path d={right ? "m6 12.5 4 4 8-9" : "m7 7 10 10M17 7 7 17"} />
              </svg>
            </span>
          ))}
        </div>
        <div className="demo-why">
          <b>Why</b>
          <p>{withFrench("« Finalement » tells you that the plan has changed. The first time you hear is a trap.")}</p>
        </div>
      </div>
    </div>
  );
}

const past = [
  { score: "6 of 12", level: "Roughly NCLC 6", day: "June 14" },
  { score: "7 of 12", level: "Roughly NCLC 7", day: "May 30" },
  { score: "5 of 12", level: "Roughly NCLC 5", day: "May 12" },
];

export function DevicesDemo() {
  const row = ({ score, level, day }: (typeof past)[number]) => (
    <li key={day}>
      <span className="font-display text-lg font-extrabold">{score}</span>
      <span className="text-sm font-bold">{level}</span>
      <span className="text-sm text-muted">{day}</span>
    </li>
  );
  return (
    <div className="demo demo-speaking" aria-hidden="true">
      <div className="laptop">
        <b>Your progress</b>
        <ul>{past.map(row)}</ul>
      </div>
      <div className="phone">
        <b>Your progress</b>
        <ul>{past.slice(0, 2).map(row)}</ul>
      </div>
    </div>
  );
}
