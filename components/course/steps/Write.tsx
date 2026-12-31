import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createDraft } from "@/components/check/draft";
import { TextBox } from "@/components/check/TextBox";
import { checksMade, tipsForWriting, checksLimit } from "@/components/check/tip-text";
import { Tips } from "@/components/check/Tips";
import { useDraft } from "@/components/check/use-draft";
import { wordsText } from "@/components/check/words-text";
import { unbroken } from "@/components/French";
import type { LearnerStorage } from "@/components/test-runner/learner-storage";
import type { Step } from "@/content/course/steps";
import type { Draft } from "@/lib/checks/types";
import { countWords, isLongEnough } from "@/lib/exam/words";
import type { CourseApi } from "../api";
import { Checklist } from "../Checklist";
import { workKey } from "../outbox";
import { StepClock } from "../StepClock";
import { saveText } from "../save-text";
import { stepNames } from "../step-names";
import { TextTrouble } from "../TextTrouble";
import { Continue, StepTitle, type StepProps } from "./parts";

const forms = { 1: "A message", 2: "An article", 3: "Two opinions, then yours" };

/** A writing task: the learner writes, then sees tips, a checklist and a model answer. Not scored. */
export function Write({
  step,
  lessonId,
  saved,
  storage,
  api,
  onDraft,
  backTo,
  onNext,
  onSkip,
}: Omit<StepProps<Extract<Step, { type: "write" }>>, "onNext"> & {
  lessonId: string;
  /** The text that the server had when it made the page. */
  saved: Draft;
  storage: LearnerStorage;
  api: CourseApi["work"];
  /** The text or its way to the server has changed. `stuck`: it doesn't get there for now. */
  onDraft: (stuck: boolean) => void;
  /** The learner is here only for the text, before their run has come this far: the number of the step they go back to. */
  backTo: number | null;
  /** `enough`: the text is as long as the task asks for at least, so the task counts as done. */
  onNext: (enough: boolean) => void;
  onSkip: () => void;
}) {
  const [draft, state] = useDraft(() => createDraft({ checkId: step.id, saved, storage, api, key: workKey(lessonId, step.id) }));
  const [done, setDone] = useState(false);
  const [empty, setEmpty] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const conflict = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const [wasDone, setWasDone] = useState(false);
  useEffect(() => {
    if (done) result.current!.focus();
    else if (wasDone) box.current!.focus();
  }, [done, wasDone]);

  const text = state?.text ?? saved.text;
  const { notice = null, other = null, unsent = false } = state ?? {};
  const enough = isLongEnough(text, step);
  const stuck = !!notice || !!other;
  const tell = useEffectEvent(onDraft);
  useEffect(() => tell(stuck), [state, stuck]);
  useEffect(() => () => tell(false), []);

  function finish() {
    if (other) return conflict.current?.focus();
    setEmpty(!text.trim());
    if (!text.trim()) return box.current!.focus();
    draft.leave(); // sends it now, without waiting for a pause
    setDone(true);
    setWasDone(true);
  }

  return (
    <>
      <StepTitle kind={`${stepNames.write}, task ${step.task}`}>{forms[step.task]}</StepTitle>
      <p lang="fr" className="note py-4 text-lg leading-relaxed whitespace-pre-line">
        {unbroken(step.prompt)}
      </p>
      <StepClock over={done} hint="In the exam the three tasks share 60 minutes." />
      {done ? (
        <section aria-labelledby="your-text" className="grid gap-3">
          <h3 id="your-text" ref={result} tabIndex={-1} className="font-display text-xl font-extrabold">
            Your text
          </h3>
          <p lang="fr" className="note text-lg wrap-anywhere whitespace-pre-wrap">
            {text}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-x-5">
            <p className="text-muted">{wordsText(countWords(text))}. Not scored.</p>
            <button type="button" onClick={() => setDone(false)} className="link cursor-pointer">
              Change my text
            </button>
          </div>
        </section>
      ) : (
        <TextBox ref={box} text={text} onChange={draft.change} readOnly={!state} minWords={step.minWords} maxWords={step.maxWords}>
          {/* Before the device has been read, there may be a text that isn't saved. */}
          <p className="text-muted">{state && saveText(unsent, stuck)}</p>
        </TextBox>
      )}
      <TextTrouble draft={draft} state={state} text={text} box={box} conflict={conflict}>
        {empty && !text.trim() && <p>There is no text yet. Write a few sentences first{backTo ? "" : ", or skip this task for now"}.</p>}
      </TextTrouble>
      {done ? (
        <>
          <Tips tips={tipsForWriting(text, step)} looked={checksMade(text, step)}>
            {checksLimit(true)}
          </Tips>
          <Checklist title="Check your text" items={step.checklist} />
          <ModelAnswer text={step.modelAnswer}>One good way to do this task, to compare with yours.</ModelAnswer>
          {!enough && <p className="note">Started, not done yet: the task asks for at least {step.minWords} words. It waits for you at the end of the lesson and on Today.</p>}
          <Continue onNext={() => onNext(enough)}>{backTo ? `Go back to step ${backTo}` : "Continue"}</Continue>
        </>
      ) : (
        <div className="step-row flex flex-wrap items-center gap-x-5 gap-y-2">
          {/* It doesn't stay in sight as in other steps: it would cover the task and the text. */}
          <button type="button" onClick={finish} disabled={!state} className="btn max-sm:w-full">
            I’m done writing
          </button>
          {!backTo && (
            <button type="button" onClick={onSkip} className="link cursor-pointer">
              Skip this task for now
            </button>
          )}
        </div>
      )}
    </>
  );
}

export const ModelAnswer = ({ text, id = "model", of, children }: { text: string; id?: string; /** The id of a heading that says which task this is, when a page has several. */ of?: string; children: string }) => (
  <section aria-labelledby={of ? `${of} ${id}` : id} className="panel p-5 sm:p-8">
    <h3 id={id} className="font-display text-2xl font-extrabold">
      A model answer
    </h3>
    <p className="mt-2 text-muted">{children}</p>
    <p lang="fr" className="note mt-4 text-lg leading-relaxed whitespace-pre-line">
      {unbroken(text)}
    </p>
  </section>
);
