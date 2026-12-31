import { useEffect, useRef, useState } from "react";
import { unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { shuffled } from "@/lib/course/answers";
import { LessonText } from "../LessonText";
import { stepNames } from "../step-names";
import { CheckButtons, Feedback, RightAnswer, StepTitle, useMark, type MarkedProps } from "./parts";

const chip = "min-h-12 cursor-pointer rounded-xl border-2 px-3.5 py-2 text-lg font-bold";

/** The words are pressed one after another. Pressed again, in either place, a word goes back. */
export function Order({ step, seed, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "order" }>>) {
  const { mark, round, check, again } = useMark(onAnswer);
  const words = shuffled(step.words, seed);
  /** Positions in `words`, in the learner's order. */
  const [line, setLine] = useState<number[]>([]);
  const bank = useRef<HTMLDivElement>(null);
  const wordButton = (position: number) => bank.current!.querySelectorAll("button")[position];
  useEffect(() => {
    if (round) bank.current!.querySelector("button")!.focus();
  }, [round]);

  const sentence = line.map((position) => words[position]).join(" ");
  const toggle = (position: number) => setLine(line.includes(position) ? line.filter((other) => other !== position) : [...line, position]);
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (line.length === words.length && !mark) check(sentence === step.words.join(" ") ? "right" : "wrong");
      }}
    >
      <StepTitle kind={stepNames.order}>
        <LessonText>{step.prompt}</LessonText>
      </StepTitle>
      <div role="group" aria-label="Your sentence" className="note flex min-h-20 flex-wrap items-center gap-2 py-3">
        {line.length === 0 && <p className="text-muted">{mark ? "You haven’t placed any words." : "Press the words in the right order."}</p>}
        {line.map((position) =>
          mark ? (
            <span key={position} lang="fr" className="text-lg font-bold">
              {words[position]}
            </span>
          ) : (
            <button
              key={position}
              type="button"
              lang="fr"
              onClick={() => {
                toggle(position);
                // This button goes away; the same word below stays.
                wordButton(position).focus();
              }}
              className={`${chip} border-spruce bg-background hover:bg-soft`}
            >
              {words[position]}
            </button>
          ),
        )}
      </div>
      <p role="status" lang="fr" className="sr-only">
        {!mark && sentence}
      </p>
      {mark ? (
        <Feedback
          mark={mark}
          why={step.why}
          answer={<RightAnswer en={step.en}>{unbroken(step.words.join(" "))}</RightAnswer>}
          onAgain={() => {
            setLine([]);
            again();
          }}
          onNext={onNext}
        />
      ) : (
        <>
          <div ref={bank} role="group" aria-label="Words to place" className="flex flex-wrap gap-2.5">
            {words.map((word, position) => (
              <button
                key={position}
                type="button"
                lang="fr"
                aria-pressed={line.includes(position)}
                onClick={() => toggle(position)}
                className={`${chip} border-control bg-background hover:border-spruce aria-pressed:border-dashed aria-pressed:border-line aria-pressed:font-normal aria-pressed:text-muted`}
              >
                {word}
              </button>
            ))}
          </div>
          <CheckButtons
            ready={line.length === words.length}
            missing="Use all the words first."
            answered={answered}
            onShow={() => check("wrong")}
            onNext={onNext}
          />
        </>
      )}
    </form>
  );
}
