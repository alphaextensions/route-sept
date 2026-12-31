import { useState } from "react";
import { SpeakingQuestion, type KeptRecording } from "@/components/check/SpeakingQuestion";
import type { Step } from "@/content/course/steps";
import { withExtra } from "@/lib/exam/extra-time";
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
  /** The time that the learner asked for counts for each answer to the examiner too. */
  const [interviews] = useState(() =>
    steps.map((step) => (step.type === "speak" ? step.questions?.map(({ text, seconds }) => ({ text, seconds: withExtra(seconds, extra) })) : undefined)),
  );
  function goOn(did: boolean) {
    sitting.choose(step.id, did ? 0 : 1);
    if (last) onEnd();
    else sitting.goTo(position + 1);
  }
  return (
    <SpeakingQuestion
      key={`${run.run} ${step.id}`}
      exam
      title={`Task ${step.task} of ${steps.length}`}
      heading="h2"
      question={{ text: step.prompt }}
      interview={interviews[position]}
      replies={step.task === 2}
      maxSeconds={withExtra(step.seconds, extra)}
      prepareSeconds={withExtra(step.prepSeconds, extra)}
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
