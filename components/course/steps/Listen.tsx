import { useEffect, useRef, useState } from "react";
import { markQuoted, unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { SpeakButton, useVoice } from "../SpeakButton";
import { stepNames } from "../step-names";
import { Options } from "./Options";
import { StepTitle, type MarkedProps } from "./parts";
import { Question } from "./Read";

/** Heard once, as in the exam, then the question. Without a French voice, the text is there to read. */
export function Listen({ step, seed, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "listen" }>>) {
  const voice = useVoice();
  const [heard, setHeard] = useState(false);
  /** Why the text shows before the answer. */
  const [reading, setReading] = useState<"chosen" | "failed" | null>(null);
  const [checked, setChecked] = useState(false);
  const asked = useRef<HTMLDivElement>(null);

  const noVoice = voice === "no" && !heard;
  const text = noVoice || reading || checked;
  const open = heard || noVoice || !!reading;
  useEffect(() => {
    // The question has just appeared, after the recording. Without a voice it was there from the start.
    if (heard || reading) asked.current!.focus();
  }, [heard, reading]);

  const twoVoices = new Set(step.script.map((line) => line.voice)).size > 1;
  const script = (
    <div className="note grid gap-3 py-4">
      {step.script.map(({ voice, text }, i) => (
        <p key={i} className="text-lg leading-relaxed">
          {twoVoices && <span className="block text-sm text-muted">{voice === "F" ? "Woman" : "Man"}</span>}
          <span lang="fr" className="whitespace-pre-line">
            {checked ? markQuoted(text, step.why) : unbroken(text)}
          </span>
        </p>
      ))}
      {checked && step.why.includes("«") && <p className="text-sm text-muted">The marked words are the ones quoted in the explanation.</p>}
    </div>
  );

  return (
    <>
      <StepTitle kind={stepNames.listen}>{noVoice || reading ? "Read, then answer the question" : "Listen, then answer the question"}</StepTitle>
      {noVoice && <p>This device has no French voice, so here is the text to read instead.</p>}
      {reading === "failed" && <p role="status">The sound didn’t play, so here is the text to read instead.</p>}
      {!noVoice && reading !== "failed" && (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <SpeakButton
              lines={step.script}
              className={`max-sm:w-full ${heard ? "btn-quiet" : ""}`}
              onDone={(outcome) => {
                if (outcome === "failed") setReading("failed");
                else setHeard(true);
              }}
            >
              {heard ? "Play again" : "Play the recording"}
            </SpeakButton>
            {!text && (
              <button type="button" onClick={() => setReading("chosen")} className="link cursor-pointer">
                Read the text instead
              </button>
            )}
          </div>
          <p className="text-muted">
            {heard ? "In the exam you hear it once. Here you can listen again." : "In the exam you hear each recording once, so listen for the main point first."}
          </p>
        </div>
      )}
      {text && script}
      {open && (
        <div ref={asked} tabIndex={-1} className="grid scroll-mt-6 gap-5">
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
        </div>
      )}
    </>
  );
}
