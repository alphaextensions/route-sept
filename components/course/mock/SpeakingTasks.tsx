import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { SpeakingQuestion, type KeptRecording } from "@/components/check/SpeakingQuestion";
import type { Step } from "@/content/course/steps";
import { interviewCues } from "@/lib/exam/examiner";
import { speakingTime } from "../speaking-time";
import type { PaperRun } from "./paper-run";
import type { PartProps } from "./PaperPlayer";

/** The interview of task 1 runs on one clock too, as in the exam. In task 3, a paper without interruptions has its questions one by one. */
function timesOf(step: Step, extra: PaperRun["extra"]) {
  if (step.type !== "speak") return null;
  const { questions, script, ...times } = speakingTime(step, extra);
  if (step.task !== 1 || !questions) return { ...times, questions, script };
  return { ...times, questions: undefined, script: { kind: "questions" as const, cues: interviewCues(questions, times.seconds) } };
}

/** Three tasks, each recorded once against its own clock. Ideas and model answers wait for the end. */
export function SpeakingTasks({ paper: { steps }, sitting, run, onKeep, onEnd }: PartProps & {
  run: PaperRun;
  onKeep: (step: string, recording: KeptRecording) => void;
  onEnd: () => void;
}) {
  const [microphone, setMicrophone] = useState(true);
  const { position, extra } = run;
  const step = steps[position] as Extract<Step, { type: "speak" }>;
  const last = position === steps.length - 1;
  const [times] = useState(() => steps.map((step) => timesOf(step, extra)));
  const { seconds, prepSeconds, questions, script } = times[position]!;
  /** Goes up to begin the task anew. */
  const [round, setRound] = useState(0);
  useEffect(() => {
    // The browser may keep the page and bring it back. Nothing recorded may be kept with it.
    const onLeave = () => flushSync(() => setRound((round) => round + 1));
    addEventListener("pagehide", onLeave);
    return () => removeEventListener("pagehide", onLeave);
  }, []);
  function goOn(did: boolean) {
    sitting.choose(step.id, did ? 0 : 1);
    if (last) onEnd();
    else sitting.goTo(position + 1);
  }
  return (
    <SpeakingQuestion
      key={`${run.run} ${step.id} ${round}`}
      exam
      title={`Task ${step.task} of ${steps.length}`}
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
      next={last ? "Finish the paper" : `Go on to task ${position + 2}`}
      onNext={(_, kept) => {
        if (kept) onKeep(step.id, kept);
        goOn(true);
      }}
      skip={
        <button type="button" onClick={() => goOn(false)} className="link cursor-pointer">
          Skip this task
        </button>
      }
    />
  );
}
