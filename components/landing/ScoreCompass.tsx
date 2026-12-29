"use client";

import { useState } from "react";
import { Dial } from "@/components/Dial";

export type Paper = {
  name: string;
  colour: string;
  /** What the exam paper holds. */
  holds: string;
  outOf: number;
  /** The lowest score for each level, in the order of `levels`. */
  minimums: number[];
  example: number;
};

const words = new Intl.ListFormat("en-CA", { type: "conjunction" });

const describe = (level: number) => (level < 4 ? "Below NCLC 4" : level >= 10 ? "NCLC 10 or higher" : `NCLC ${level}`);

/** Type four scores; each needle turns to its level, and the lowest is named. */
export function ScoreCompass({ levels, papers }: { levels: number[]; papers: Paper[] }) {
  const [typed, setTyped] = useState(() => papers.map(({ example }) => String(example)));
  const [own, setOwn] = useState(false);

  const read = papers.map((paper, i) => {
    const text = typed[i].trim();
    const score = Number(text);
    const wrong = text !== "" && !(/^\d+$/.test(text) && score <= paper.outOf);
    const level = text === "" || wrong ? null : paper.minimums.reduce((reached, minimum, j) => (score >= minimum ? levels[j] : reached), 3);
    return { ...paper, wrong, level };
  });
  const known = read.flatMap((paper) => (paper.level === null ? [] : [{ ...paper, level: paper.level }]));
  const lowest = Math.min(...known.map(({ level }) => level));
  const weakest = known.filter(({ level }) => level === lowest);
  const seven = levels.indexOf(7);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-16 gap-y-10 lg:grid-cols-2">
      <div className="mx-auto w-full max-w-lg">
        <Dial needles={known} />
        <div className="mt-5 min-h-24 text-center" role="status">
          {known.length === 0 ? (
            <p className="text-lg">Type a score to turn its needle.</p>
          ) : (
            <>
              <p className="font-display text-2xl font-extrabold text-balance">
                {known.length < 4
                  ? `${words.format(known.map(({ name }) => name))}: lowest is ${describe(lowest)}`
                  : lowest >= 7
                    ? `All four at NCLC 7 or higher`
                    : `${words.format(weakest.map(({ name }) => name))} to work on first`}
              </p>
              {lowest < 7 && (
                <p className="mt-1.5 text-muted">
                  NCLC 7 starts at {words.format(weakest.map(({ name, minimums }) => `${minimums[seven]} in ${name.toLowerCase()}`))}.
                </p>
              )}
            </>
          )}
        </div>
      </div>
      <div>
        <p className="mb-3 font-bold">{own ? "Your scores" : "Example scores. Type your own."}</p>
        <ul className="panel divide-y-2 divide-line">
          {read.map(({ name, colour, holds, outOf, level, wrong }, i) => (
            <li key={name} className="grid grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-4 sm:px-5">
              <label htmlFor={`score-${name}`}>
                <span className="block font-display text-xl font-extrabold" style={{ color: colour }}>
                  {name}
                </span>
                <span className="block text-sm text-muted">{holds}</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={`score-${name}`}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={3}
                  value={typed[i]}
                  aria-invalid={wrong}
                  aria-describedby={`level-${name}`}
                  onFocus={(event) => event.target.select()}
                  onChange={(event) => {
                    setOwn(true);
                    setTyped(typed.map((text, j) => (j === i ? event.target.value : text)));
                  }}
                  className="field w-16 px-1 sm:w-20 text-center font-display text-xl font-extrabold tabular-nums"
                />
                <span className="w-12 text-sm text-muted">of {outOf}</span>
              </div>
              <p id={`level-${name}`} className={`col-span-2 mt-1.5 font-bold ${level === 7 || wrong ? "text-maple" : ""}`}>
                {wrong ? `Type a whole number from 0 to ${outOf}` : level === null ? "No score yet" : describe(level)}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
