"use client";

import { unbroken, withFrench } from "@/components/French";
import { FrenchWords } from "@/components/FrenchWords";
import type { AnswerInput } from "@/lib/attempts/types";

export const LETTERS = ["A", "B", "C", "D"];

export function OptionList({
  name,
  labelledBy,
  options,
  chosen,
  onChoose,
  languages,
  right,
}: {
  name: string;
  labelledBy: string;
  options: string[];
  chosen: number | null;
  onChoose: (position: NonNullable<AnswerInput["position"]>) => void;
  /** Of each option. French when missing, as in the exam. */
  languages?: ("fr" | "en")[];
  /** The right option's position, once the answer is checked. Then nothing can be chosen any more. */
  right?: number;
}) {
  const checked = right !== undefined;
  // Once checked there is nothing to choose, and the words of an option can be tapped: a label would take the tap.
  const Row = checked ? "div" : "label";
  const look = (position: number) => {
    if (!checked) return "cursor-pointer border-control hover:border-spruce has-checked:border-spruce has-checked:bg-soft";
    return position === right ? "border-spruce bg-soft" : position === chosen ? "border-text" : "border-line";
  };
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="grid gap-2.5">
      {options.map((option, position) => (
        <Row
          key={position}
          className={`relative grid min-h-14 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-xl border-2 px-3.5 py-2.5 shadow-[0_3px_0_var(--line)] ${look(position)} has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-spruce`}
        >
          <input
            type="radio"
            name={name}
            checked={chosen === position}
            disabled={checked}
            aria-labelledby={checked ? `${name}-option-${position}${right === position || chosen === position ? ` ${name}-mark-${position}` : ""}` : undefined}
            // A screen reader says the name of a control in the control's own language.
            lang={languages?.[position] === "en" ? undefined : "fr"}
            onChange={() => onChoose(position as NonNullable<AnswerInput["position"]>)}
            // Invisible over the whole row, so that touch screen readers find it where it shows.
            className="peer absolute inset-0 enabled:cursor-pointer opacity-0"
          />
          <span
            aria-hidden="true"
            // With forced colours the filled circle is what shows the choice: borders and backgrounds are all the same there.
            className="grid size-8 place-items-center rounded-full bg-soft font-display font-bold text-muted peer-checked:bg-spruce peer-checked:text-on-spruce forced-colors:forced-color-adjust-none forced-colors:bg-[Canvas] forced-colors:text-[CanvasText] forced-colors:peer-checked:bg-[Highlight] forced-colors:peer-checked:text-[HighlightText]"
          >
            {LETTERS[position]}
          </span>
          <span id={checked ? `${name}-option-${position}` : undefined} lang={languages?.[position] === "en" ? undefined : "fr"} className={checked ? "relative" : undefined}>
            {languages?.[position] === "en" ? withFrench(option) : checked ? <FrenchWords text={option} /> : unbroken(option)}
          </span>
          {checked && (right === position || chosen === position) && (
            <span id={`${name}-mark-${position}`} className="col-start-2 flex flex-wrap gap-x-4 text-sm font-bold">
              {right === position && (
                <span className="text-spruce">
                  <span aria-hidden="true">✓ </span>Right answer
                </span>
              )}
              {chosen === position && (
                <span>
                  {right !== position && <span aria-hidden="true">✗ </span>}Your answer
                </span>
              )}
            </span>
          )}
        </Row>
      ))}
    </div>
  );
}
