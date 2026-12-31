import { useEffect, useRef, useState } from "react";
import { unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { checkTyped } from "@/lib/course/answers";
import { LessonText } from "../LessonText";
import { stepNames } from "../step-names";
import { CheckButtons, Feedback, RightAnswer, StepTitle, useMark, type MarkedProps } from "./parts";

export function Gap({ step, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "gap" }>>) {
  const { mark, round, check, again } = useMark(onAnswer);
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (round) input.current!.focus();
  }, [round]);
  const [before, after] = unbroken(step.sentence).split("___");
  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (typed.trim() && !mark) check(checkTyped(typed, step.answers));
      }}
    >
      <StepTitle kind={stepNames.gap}>
        <LessonText>{step.prompt}</LessonText>
      </StepTitle>
      <p lang="fr" className="note py-4 text-xl leading-[3.25rem]">
        {before}
        <label htmlFor="gap" lang="en" className="sr-only">
          Missing word or words
        </label>
        <input
          ref={input}
          id="gap"
          value={typed}
          onChange={({ target }) => setTyped(target.value)}
          readOnly={!!mark}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={120}
          className="field mx-1 w-48 max-w-full text-center font-bold read-only:border-line"
        />
        {after}
      </p>
      {step.hint && !mark && (
        <p className="text-muted">
          Hint: <LessonText>{step.hint}</LessonText>
        </p>
      )}
      {mark ? (
        <Feedback
          mark={mark}
          why={step.why}
          answer={
            mark !== "right" && (
              <RightAnswer>
                {before}
                <mark>{step.answers[0]}</mark>
                {after}
              </RightAnswer>
            )
          }
          onAgain={() => {
            setTyped("");
            again();
          }}
          onNext={onNext}
        >
          {mark === "accents" && <p>Only the accents or special letters differ.</p>}
        </Feedback>
      ) : (
        <CheckButtons ready={!!typed.trim()} missing="Type your answer first." answered={answered} onShow={() => check("wrong")} onNext={onNext} />
      )}
    </form>
  );
}
