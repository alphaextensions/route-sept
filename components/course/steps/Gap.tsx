import { useEffect, useRef, useState } from "react";
import { unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { checkTyped } from "@/lib/course/answers";
import { LessonText } from "../LessonText";
import { stepNames } from "../step-names";
import { Almost, CheckButtons, Feedback, RightAnswer, StepTitle, useMark, type TypedProps } from "./parts";

export function Gap({ step, answered, slipped, onSlip, onAnswer, onNext }: TypedProps<Extract<Step, { type: "gap" }>>) {
  const { mark, round, almost, check, again } = useMark(onAnswer, { answered, slipped, onSlip });
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (round) input.current!.focus();
  }, [round]);
  const [before, after] = unbroken(step.sentence).split("___");
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!typed.trim() || mark) return;
        check(checkTyped(typed, step.answers));
        input.current!.focus(); // to correct it; a result takes the focus itself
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
          aria-invalid={almost || undefined}
          aria-describedby={almost ? "almost" : undefined}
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
      <Almost show={almost} counts={!answered && round === 0} />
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
