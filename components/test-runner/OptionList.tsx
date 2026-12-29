"use client";

import type { AnswerInput } from "@/lib/attempts/types";

export const LETTERS = ["A", "B", "C", "D"];

export function OptionList({
  name,
  labelledBy,
  options,
  chosen,
  onChoose,
}: {
  name: string;
  labelledBy: string;
  options: string[];
  chosen: number | null;
  onChoose: (position: NonNullable<AnswerInput["position"]>) => void;
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="grid gap-2.5">
      {options.map((option, position) => (
        <label
          key={position}
          className="relative grid min-h-14 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border-2 border-control px-3.5 py-2.5 shadow-[0_3px_0_var(--line)] hover:border-spruce has-checked:border-spruce has-checked:bg-soft has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-spruce"
        >
          <input
            type="radio"
            name={name}
            checked={chosen === position}
            onChange={() => onChoose(position as NonNullable<AnswerInput["position"]>)}
            // Invisible over the whole row, so that touch screen readers find it where it shows.
            className="peer absolute inset-0 cursor-pointer opacity-0"
          />
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-full bg-soft font-display font-bold text-muted peer-checked:bg-spruce peer-checked:text-on-spruce"
          >
            {LETTERS[position]}
          </span>
          <span lang="fr">{option}</span>
        </label>
      ))}
    </div>
  );
}
