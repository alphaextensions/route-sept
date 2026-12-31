import { useEffect, useRef, useState } from "react";
import { markQuoted, unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { SpeakButton, useVoice } from "../SpeakButton";
import { stepNames } from "../step-names";
import { Options } from "./Options";
import { StepTitle, type MarkedProps } from "./parts";
import { Question } from "./Read";

/** Heard once, as in the exam, then the question. The text shows only when the learner asks for it, or the device has no French voice. */
export function Listen({ step, seed, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "listen" }>>) {
  const voice = useVoice();
  const [heard, setHeard] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The learner has asked for the text. */
  const [reading, setReading] = useState(false);
  const [checked, setChecked] = useState(false);
  const asked = useRef<HTMLDivElement>(null);

  const noVoice = voice === "no" && !heard;
  const text = noVoice || reading || checked;
  const open = heard || noVoice || reading;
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
      {noVoice ? (
        <p>This device has no French voice, so here is the text to read instead. The exam has no text.</p>
      ) : (
        <div className="grid gap-3">
          <div>
            <SpeakButton
              lines={step.script}
              className={`max-sm:w-full ${heard ? "btn-quiet" : ""}`}
              onDone={(outcome) => {
                setFailed(outcome === "failed");
                if (outcome !== "failed") setHeard(true);
              }}
            >
              {heard ? "Play again" : "Play the recording"}
            </SpeakButton>
          </div>
          <p role="status" className="empty:sr-only">
            {failed && "The sound didn’t play. Check the volume and try again, or show the text below."}
          </p>
          <p className="text-muted">
            {heard ? "In the exam you hear it once. Here you can listen again." : "In the exam you hear each recording once, so listen for the main point first."}
          </p>
          {!text && (
            <div>
              <button type="button" onClick={() => setReading(true)} className="link cursor-pointer text-left">
                I can’t listen right now: show the text
              </button>
              <p className="text-sm text-muted">The exam has no text, so listen whenever you can.</p>
            </div>
          )}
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
