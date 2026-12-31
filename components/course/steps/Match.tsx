import { useEffect, useRef, useState } from "react";
import { unbroken, withFrench } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { shuffled } from "@/lib/course/answers";
import { languagesOf, type Language } from "@/lib/course/language";
import { LessonText } from "../LessonText";
import { stepNames } from "../step-names";
import { CheckButtons, Feedback, StepTitle, useMark, type MarkedProps } from "./parts";

const Item = ({ text, language }: { text: string; language: Language }) =>
  language === "fr" ? <span lang="fr">{unbroken(text)}</span> : <span lang="en">{withFrench(text)}</span>;

/**
 * One left item is open at a time, with the right items under it. Pressing one opens the next left item. One that another
 * left item has can be taken from it, so any answer can still change until it is checked.
 */
export function Match({ step, seed, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "match" }>>) {
  const { mark, round, check, again } = useMark(onAnswer);
  const rights = shuffled(step.pairs.map(({ right }) => right), seed);
  const languages = { left: languagesOf(step.pairs.map(({ left }) => left)), right: languagesOf(rights) };
  /** For each left item, the position in `rights` that the learner gave it. */
  const [given, setGiven] = useState<(number | null)[]>(step.pairs.map(() => null));
  const [open, setOpen] = useState<number | null>(0);
  const form = useRef<HTMLFormElement>(null);
  /** The buttons just pressed go away, so the focus moves on to what comes next. */
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    if (moved || round) form.current!.querySelector<HTMLElement>("[aria-expanded=true], [type=submit]")!.focus();
  }, [moved, round]);

  // Right items may repeat, so their words count and not their place.
  const isRight = (i: number) => given[i] !== null && rights[given[i]] === step.pairs[i].right;
  const complete = given.every((position) => position !== null);
  function give(i: number, position: number) {
    const all = given.map((other) => (other === position ? null : other)).with(i, position);
    const after = all.findIndex((other, j) => other === null && j > i);
    const next = after >= 0 ? after : all.indexOf(null);
    setGiven(all);
    setOpen(next >= 0 ? next : null);
    setMoved(moved + 1);
  }
  function clear(i: number) {
    setGiven(given.with(i, null));
    setMoved(moved + 1);
  }

  return (
    <form
      ref={form}
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (complete && !mark) check(step.pairs.every((_, i) => isRight(i)) ? "right" : "wrong");
      }}
    >
      <StepTitle kind={stepNames.match}>
        <LessonText>{step.prompt}</LessonText>
      </StepTitle>
      <ul className="grid gap-2.5">
        {step.pairs.map(({ left, right }, i) => {
          const position = given[i];
          const answer = position !== null && <Item text={rights[position]} language={languages.right[position]} />;
          if (mark) {
            return (
              <li key={i} className={`grid gap-1 rounded-xl border-2 px-4 py-3 ${isRight(i) ? "border-spruce" : "border-control"}`}>
                <span className="font-bold">
                  <Item text={left} language={languages.left[i]} />
                </span>
                {answer && (
                  <span className={isRight(i) ? "" : "text-muted"}>
                    <span aria-hidden="true">{isRight(i) ? "✓ " : "✗ "}</span>
                    <span className="sr-only">{isRight(i) ? "Right: " : "Not this one: "}</span>
                    {answer}
                  </span>
                )}
                {!isRight(i) && (
                  <span>
                    <span className="text-sm text-muted">The right match: </span>
                    <span className="font-bold">
                      <Item text={right} language={languages.right[rights.indexOf(right)]} />
                    </span>
                  </span>
                )}
              </li>
            );
          }
          const active = open === i;
          return (
            <li key={i} className={`rounded-xl border-2 ${active ? "border-spruce bg-soft" : "border-control"}`}>
              <button
                type="button"
                lang={languages.left[i]}
                aria-expanded={active}
                onClick={() => setOpen(active ? null : i)}
                className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left"
              >
                <span className="min-w-0">
                  <span className="block font-bold">
                    <Item text={left} language={languages.left[i]} />
                  </span>{" "}
                  {answer && <span className="block text-spruce">{answer}</span>}
                </span>
                <svg viewBox="0 0 24 24" className={`size-5 shrink-0 text-muted ${active ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {active && (
                <ul className="grid gap-2 px-3 pb-3 sm:px-4 sm:pb-4">
                  {rights.map((text, j) => {
                    const holder = given.indexOf(j);
                    const taken = holder >= 0 && holder !== i;
                    return (
                      <li key={j}>
                        <button
                          type="button"
                          // A screen reader says the name of a control in the control's own language.
                          lang={languages.right[j]}
                          onClick={() => give(i, j)}
                          className={`min-h-12 w-full cursor-pointer rounded-xl border-2 px-3.5 py-2 text-left hover:border-spruce ${taken ? "border-dashed border-control" : holder === i ? "border-spruce bg-background" : "border-line bg-background"}`}
                        >
                          <Item text={text} language={languages.right[j]} />
                          {taken && (
                            <>
                              {" "}
                              <span lang="en" className="block text-sm text-muted">
                                Now with: <Item text={step.pairs[holder].left} language={languages.left[holder]} />
                              </span>
                            </>
                          )}
                        </button>
                      </li>
                    );
                  })}
                  {position !== null && (
                    <li>
                      <button type="button" onClick={() => clear(i)} className="link cursor-pointer">
                        Clear this answer
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {mark ? (
        <Feedback
          mark={mark}
          onAgain={() => {
            // The right pairs stay.
            const kept = given.map((position, i) => (isRight(i) ? position : null));
            setGiven(kept);
            setOpen(kept.indexOf(null));
            again();
          }}
          onNext={onNext}
        >
          <p>
            {mark === "right"
              ? "All the pairs are right."
              : `${step.pairs.filter((_, i) => isRight(i)).length} of ${step.pairs.length} pairs are right. The list above shows the others.`}
          </p>
        </Feedback>
      ) : (
        <CheckButtons ready={complete} missing="Match every item first." answered={answered} onShow={() => check("wrong")} onNext={onNext} />
      )}
    </form>
  );
}
