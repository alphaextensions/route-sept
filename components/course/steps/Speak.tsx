import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { SpeakingQuestion } from "@/components/check/SpeakingQuestion";
import { ExtraTimeNote } from "@/components/ExtraTimeNote";
import { unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import type { ExtraTime } from "@/lib/exam/extra-time";
import { scriptIntro } from "@/lib/exam/examiner";
import { Checklist } from "../Checklist";
import { interviewWords, NO_REPLIES, timeText } from "../interview";
import { LessonText } from "../LessonText";
import { stepNames } from "../step-names";
import { speakingTime } from "../speaking-time";
import { MainAction, StepTitle, type StepProps } from "./parts";
import { ModelAnswer } from "./Write";

/** A speaking task with the initial test's recorder. The recording stays in this page's memory. Not scored. */
export function Speak({ step, extra, onNext, onSkip }: StepProps<Extract<Step, { type: "speak" }>> & { extra: ExtraTime; onSkip: () => void }) {
  const [{ seconds, prepSeconds, questions, script }] = useState(() => speakingTime(step, extra));
  // Time to prepare runs only once the learner has asked for it.
  const [started, setStarted] = useState(step.prepSeconds === 0);
  const [microphone, setMicrophone] = useState(true);
  /** Goes up to begin anew, which switches the microphone off and forgets the recording. */
  const [round, setRound] = useState(0);
  useEffect(() => {
    // The browser may keep the page and bring it back. Nothing recorded may be kept with it.
    const onLeave = () =>
      flushSync(() => {
        setStarted(step.prepSeconds === 0);
        setRound((round) => round + 1);
      });
    addEventListener("pagehide", onLeave);
    return () => removeEventListener("pagehide", onLeave);
  }, [step]);

  const title = `${stepNames.speak}, task ${step.task}`;
  const ideas = (
    <section aria-label="Ideas" className="grid gap-2">
      <h3 className="font-bold">Ideas you can use</h3>
      <ul className="grid list-disc gap-1.5 pl-5">
        {step.ideas.map((idea) => (
          <li key={idea}>
            <LessonText>{idea}</LessonText>
          </li>
        ))}
      </ul>
      <ExtraTimeNote extra={extra} />
      <p className="mt-1 text-sm text-muted">Your recording stays on this device and is gone when you leave this step. Not scored.</p>
    </section>
  );
  const skip = (
    <button type="button" onClick={onSkip} className="link cursor-pointer">
      Skip this task for now
    </button>
  );

  if (!started) {
    return (
      <>
        <StepTitle kind={title}>Prepare, then speak</StepTitle>
        <p lang="fr" className="note py-5 text-2xl font-bold text-balance whitespace-pre-line">
          {unbroken(step.prompt)}
        </p>
        <p className="text-lg">
          You have {timeText(prepSeconds)} to prepare
          {questions ? `. ${interviewWords(questions, step.task === 2).intro}` : `, then up to ${timeText(seconds)} to speak.`}
        </p>
        {script && <p className="text-lg">{scriptIntro(script)}</p>}
        {step.task === 2 && !questions && !script && <p className="note">{NO_REPLIES}</p>}
        {ideas}
        <div className="step-row flex flex-wrap items-center gap-x-5 gap-y-2">
          <MainAction>
            <button type="button" onClick={() => setStarted(true)} className="btn max-sm:w-full">
              Start preparing
            </button>
          </MainAction>
          {skip}
        </div>
      </>
    );
  }
  return (
    <SpeakingQuestion
      key={round}
      title={title}
      heading="h2"
      question={{ text: step.prompt }}
      interview={questions}
      script={script}
      replies={step.task === 2}
      maxSeconds={seconds}
      prepareSeconds={prepSeconds}
      microphone={microphone}
      onMicrophone={setMicrophone}
      busy={false}
      next="Continue"
      onNext={onNext}
      ideas={ideas}
      skip={skip}
      afterwards={(speech) => (
        <>
          {/* With an examiner, the recording holds both voices. */}
          {speech && !questions && !script && (
            <p className="text-lg">
              You spoke for about {timeText(speech.seconds)} of {timeText(seconds)}.
            </p>
          )}
          {step.checklist && (
            <Checklist title="Check your recording" items={step.checklist}>
              Play your recording and tick what you hear. This list isn’t saved, like the recording.
            </Checklist>
          )}
          <ModelAnswer text={step.modelAnswer}>One way to answer. Yours can be different: compare the ideas, then record it again if you like.</ModelAnswer>
        </>
      )}
    />
  );
}
