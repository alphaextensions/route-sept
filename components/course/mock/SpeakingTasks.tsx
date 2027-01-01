import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { SpeakingQuestion, type KeptRecording } from "@/components/check/SpeakingQuestion";
import type { Step } from "@/content/course/steps";
import { speakingTime } from "../speaking-time";
import type { PaperRun } from "./paper-run";
import type { PartProps } from "./PaperPlayer";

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
  const [times] = useState(() => steps.map((step) => (step.type === "speak" ? speakingTime(step, extra) : null)));
  const { seconds, prepSeconds, questions } = times[position]!;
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
