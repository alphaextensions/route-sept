"use client";

import { useState, type CSSProperties } from "react";
import { angleOf, onDial } from "./scene";

export type Paper = {
  name: string;
  colour: string;
  /** What the exam paper holds. */
  holds: string;
  outOf: number;
  /** The lowest score for each level, in the order of `levels`. */
  minimums: number[];
};

const centre = { x: 250, y: 250 };

/** Moves a needle over the levels and shows the lowest score each paper needs there. */
export function LevelDial({ levels, papers }: { levels: number[]; papers: Paper[] }) {
  const [chosen, setChosen] = useState(7);
  const i = levels.indexOf(chosen);
  return (
    <div className="grid items-center gap-x-16 gap-y-8 lg:grid-cols-2">
      <div className="mx-auto w-full max-w-md">
        <svg viewBox="0 0 500 268" className="w-full" aria-hidden="true">
          <path d="M14 250A236 236 0 0 1 486 250" fill="none" stroke="var(--control)" strokeWidth="3" strokeLinecap="round" />
          {levels.map((level) => {
            const outer = onDial(level, 236, centre);
            const inner = onDial(level, 214, centre);
            const text = onDial(level, 182, centre);
            return (
              <g key={level}>
                <line x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} stroke="var(--control)" strokeWidth="4" strokeLinecap="round" />
                <text x={text.x} y={level === 4 || level === 10 ? text.y - 8 : text.y} className="dial-number" data-on={level === chosen} data-north={level === 7} textAnchor="middle" dominantBaseline="central">
                  {level}
                </text>
              </g>
            );
          })}
          <g className="dial-needle" style={{ transform: `rotate(${angleOf(chosen)}deg)` }}>
            <path d="M250 100 262 250H238Z" fill="var(--text)" />
          </g>
          <circle cx="250" cy="250" r="16" fill="var(--text)" />
          <circle cx="250" cy="250" r="6" fill="var(--background)" />
        </svg>
        <div className="mt-5">
          <div className="flex items-baseline justify-between font-bold">
            <label htmlFor="level-to-reach">Level to reach</label>
            <output htmlFor="level-to-reach" className={`font-display text-3xl font-extrabold ${chosen === 7 ? "text-maple" : ""}`}>NCLC {chosen}</output>
          </div>
          <input
            id="level-to-reach"
            type="range"
            min={levels[0]}
            max={levels[levels.length - 1]}
            value={chosen}
            aria-valuetext={`NCLC ${chosen}`}
            onChange={(event) => setChosen(Number(event.target.value))}
            className="range"
          />
        </div>
      </div>
      <ul className="grid gap-6">
        {papers.map(({ name, colour, holds, outOf, minimums }) => (
          <li key={name} style={{ "--paper": colour, "--share": minimums[i] / outOf } as CSSProperties}>
            <div className="flex items-end justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-extrabold" style={{ color: colour }}>
                  {name}
                </h3>
                <p className="text-sm text-muted">{holds}</p>
              </div>
              <p className="shrink-0 text-sm text-muted">
                <span className="font-display text-3xl font-extrabold text-text tabular-nums">{minimums[i]}</span> of {outOf}
              </p>
            </div>
            <div className="share" aria-hidden="true" />
          </li>
        ))}
      </ul>
    </div>
  );
}
