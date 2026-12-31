import { useState } from "react";
import { markQuoted, unbroken, withFrench } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { languagesOf } from "@/lib/course/language";
import { StepClock } from "../StepClock";
import { stepNames } from "../step-names";
import { Options } from "./Options";
import { StepTitle, type MarkedProps } from "./parts";

/** The question of a reading step, which can be in either language. */
function Question({ text }: { text: string }) {
  const french = languagesOf([text])[0] === "fr";
  return (
    <h3 id="question" lang={french ? "fr" : undefined} className="font-display text-xl font-extrabold">
      {french ? unbroken(text) : withFrench(text)}
    </h3>
  );
}

export function Read({ step, seed, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "read" }>>) {
  const [checked, setChecked] = useState(false);
  return (
    <>
      <StepTitle kind={stepNames.read}>{step.kind}</StepTitle>
      <StepClock over={checked} hint="In the exam, 39 questions in 60 minutes give you about a minute and a half for each." />
      <div className="note grid gap-3 py-4">
        <p lang="fr" className="text-lg leading-relaxed whitespace-pre-line">
          {checked ? markQuoted(step.text, step.why) : unbroken(step.text)}
        </p>
        {checked && step.why.includes("«") && <p className="text-sm text-muted">The marked words are the ones quoted in the explanation.</p>}
      </div>
      <Question text={step.question} />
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
