import { unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { LessonText } from "../LessonText";
import { questionLang, questionText } from "../Script";
import { stepNames } from "../step-names";
import { Options } from "./Options";
import { StepTitle, type MarkedProps } from "./parts";

export function Choice({ step, seed, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "choice" }>>) {
  return (
    <>
      <StepTitle kind={stepNames.choice} id="question">
        {questionLang(step.prompt) ? <span lang="fr">{questionText(step.prompt)}</span> : <LessonText>{step.prompt}</LessonText>}
      </StepTitle>
      {step.context && (
        <p lang="fr" className="note text-lg whitespace-pre-line">
          {unbroken(step.context)}
        </p>
      )}
      <Options id="question" options={step.options} why={step.why} seed={seed} answered={answered} onChecked={onAnswer} onNext={onNext} />
    </>
  );
}
