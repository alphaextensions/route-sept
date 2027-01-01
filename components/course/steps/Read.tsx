import { useState } from "react";
import type { Step } from "@/content/course/steps";
import { questionLang, questionText, ReadingText } from "../Script";
import { StepClock } from "../StepClock";
import { stepNames } from "../step-names";
import { Options } from "./Options";
import { StepTitle, type MarkedProps } from "./parts";

export function Read({ step, seed, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "read" }>>) {
  const [checked, setChecked] = useState(false);
  return (
    <>
      <StepTitle kind={stepNames.read}>{step.kind}</StepTitle>
      <StepClock over={checked} hint="In the exam, 39 questions in 60 minutes give you about a minute and a half for each." />
      <ReadingText text={step.text} why={checked ? step.why : undefined} />
      <h3 id="question" lang={questionLang(step.question)} className="font-display text-xl font-extrabold">
        {questionText(step.question, checked)}
      </h3>
      <Options
        id="question"
        options={step.options}
        why={step.why}
        seed={seed}
        answered={answered}
        onChecked={(right) => {
          setChecked(true);
          onAnswer(right);
        }}
        onNext={onNext}
      />
    </>
  );
}
