import type { Step } from "@/content/course/steps";
import { LessonText } from "../LessonText";
import { PhraseList } from "../PhraseList";
import { stepNames } from "../step-names";
import { Continue, StepTitle, type StepProps } from "./parts";

/** An explanation or a tip. */
export function Teach({ step, onNext }: StepProps<Extract<Step, { type: "explain" | "tip" }>>) {
  return (
    <>
      <StepTitle kind={stepNames[step.type]}>
        <LessonText>{step.title}</LessonText>
      </StepTitle>
      <div className={`grid gap-4 text-lg leading-relaxed ${step.type === "tip" ? "note py-4" : ""}`}>
        {step.body.map((text, i) => (
          <p key={i}>
            <LessonText>{text}</LessonText>
          </p>
        ))}
      </div>
      {step.type === "explain" && step.examples && step.examples.length > 0 && (
        <section aria-label="Examples">
          <PhraseList phrases={step.examples} />
        </section>
      )}
      <div>
        <Continue onNext={onNext} />
      </div>
    </>
  );
}
