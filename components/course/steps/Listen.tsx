import { useEffect, useRef, useState } from "react";
import { markQuoted, unbroken, withFrench } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { languagesOf } from "@/lib/course/language";
import { SpeakButton, useVoice } from "../SpeakButton";
import { speaker } from "../speak-text";
import { stepNames } from "../step-names";
import { Options } from "./Options";
import { StepTitle, type MarkedProps } from "./parts";

/**
 * As in the exam: the options are in sight from the start, the recording plays, and the question is asked after it, aloud too.
 * The text shows only when the learner asks for it, or the device has no French voice.
 */
export function Listen({ step, seed, answered, onAnswer, onNext }: MarkedProps<Extract<Step, { type: "listen" }>>) {
  const voice = useVoice();
  const [heard, setHeard] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The learner has asked for the text. */
  const [reading, setReading] = useState(false);
  const [checked, setChecked] = useState(false);
  const question = useRef<HTMLHeadingElement>(null);
  /** The focus has gone to the question, once. */
  const asked = useRef(false);

  const noVoice = voice === "no" && !heard;
  const text = noVoice || reading || checked;
  const open = heard || noVoice || reading;
  const french = languagesOf([step.question])[0] === "fr";
  function goToQuestion() {
    if (asked.current) return;
    asked.current = true;
    question.current?.focus();
  }
  useEffect(() => {
    // Without a voice the question was there from the start.
    if (reading) goToQuestion();
  }, [reading]);

  async function onPlayed(outcome: string) {
    setFailed(outcome === "failed");
    if (outcome === "failed") return;
    setHeard(true);
    // The focus moves once the question has been asked, or a screen reader would read it at the same time.
    if (outcome === "ended" && french) await speaker.speak([{ text: step.question }]);
    goToQuestion();
  }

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
            <SpeakButton lines={step.script} className={`max-sm:w-full ${heard ? "btn-quiet" : ""}`} onDone={onPlayed}>
              {heard ? "Play again" : "Play the recording"}
            </SpeakButton>
          </div>
          <p role="status" className="empty:sr-only">
            {failed && "The sound didn’t play. Check the volume and try again, or show the text below."}
          </p>
          <p className="text-muted">
            {heard
              ? "In the exam you hear it once. Here you can listen again."
              : "In the exam you hear each recording once, and the question comes after it. Look at the four answers while you listen."}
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
      {/* It keeps its place, so that the options don't move much when the question comes. */}
      <h3
        ref={question}
        id="question"
        tabIndex={-1}
        lang={open && french ? "fr" : undefined}
        className={`scroll-mt-6 font-display text-xl font-extrabold ${open ? "" : "text-muted"}`}
      >
        {!open ? "Four possible answers. The question comes after the recording." : french ? unbroken(step.question) : withFrench(step.question)}
      </h3>
      <Options
        id="question"
        options={step.options}
        why={step.why}
        seed={seed}
        answered={answered}
        open={open}
        onChecked={(right) => {
          setChecked(true);
          onAnswer(right);
        }}
        onNext={onNext}
      />
    </>
  );
}
