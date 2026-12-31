import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ChooseText, TextConflict } from "@/components/check/ChooseText";
import { createDraft } from "@/components/check/draft";
import { TextBox } from "@/components/check/TextBox";
import { tipsForWriting } from "@/components/check/tip-text";
import { Tips } from "@/components/check/Tips";
import { useDraft } from "@/components/check/use-draft";
import { wordsText } from "@/components/check/words-text";
import { unbroken } from "@/components/French";
import type { LearnerStorage } from "@/components/test-runner/learner-storage";
import type { Step } from "@/content/course/steps";
import type { Draft } from "@/lib/checks/types";
import { countWords } from "@/lib/exam/words";
import type { CourseApi } from "../api";
import { LessonText } from "../LessonText";
import { workKey } from "../outbox";
import { SaveNotice } from "../SaveNotice";
import { saveText } from "../save-text";
import { stepNames } from "../step-names";
import { Continue, MainAction, StepTitle, type StepProps } from "./parts";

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
}: StepProps<Extract<Step, { type: "write" }>> & {
  lessonId: string;
  /** The text that the server had when it made the page. */
  saved: Draft;
  storage: LearnerStorage;
  api: CourseApi["work"];
  /** The text or its way to the server has changed. `stuck`: it doesn't get there for now. */
  onDraft: (stuck: boolean) => void;
  /** The learner is here only for the text, before their run has come this far: the number of the step they go back to. */
  backTo: number | null;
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
      <div role="status" className="empty:sr-only">
        {notice && <SaveNotice notice={notice} work="Your text is" />}
      </div>
      <div role="alert" className="empty:sr-only">
        {other && <TextConflict ref={conflict} name="text" />}
        {empty && !text.trim() && <p>There is no text yet. Write a few sentences first{backTo ? "" : ", or skip this task for now"}.</p>}
      </div>
      {other && (
        <ChooseText
          text={text}
          other={other.text}
          onChoose={(choice) => {
            draft.choose(choice);
            box.current?.focus();
          }}
        />
      )}
      {done ? (
        <>
          <Tips tips={tipsForWriting(text, step)}>They look at the shape of your text, not the quality of your French.</Tips>
          <fieldset className="panel px-5 py-5 sm:px-8">
            <legend className="sr-only">Check your text</legend>
            <p aria-hidden="true" className="font-display text-2xl font-extrabold">
              Check your text
            </p>
            <ul className="mt-3 grid">
              {step.checklist.map((item) => (
                <li key={item}>
                  <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2 text-lg">
                    <input type="checkbox" className="mt-0.5 size-6 shrink-0 cursor-pointer accent-spruce" />
                    <span>
                      <LessonText>{item}</LessonText>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <ModelAnswer text={step.modelAnswer}>One good way to do this task, to compare with yours.</ModelAnswer>
          <Continue onNext={onNext}>{backTo ? `Go back to step ${backTo}` : "Continue"}</Continue>
        </>
      ) : (
        <div className="step-row flex flex-wrap items-center gap-x-5 gap-y-2">
          <MainAction>
            <button type="button" onClick={finish} disabled={!state} className="btn max-sm:w-full">
              I’m done writing
            </button>
          </MainAction>
          {!backTo && (
            <button type="button" onClick={onNext} className="link cursor-pointer">
              Skip this task for now
            </button>
          )}
        </div>
      )}
    </>
  );
}

export const ModelAnswer = ({ text, children }: { text: string; children: string }) => (
  <section aria-labelledby="model" className="panel p-5 sm:p-8">
    <h3 id="model" className="font-display text-2xl font-extrabold">
      A model answer
    </h3>
    <p className="mt-2 text-muted">{children}</p>
    <p lang="fr" className="note mt-4 text-lg leading-relaxed whitespace-pre-line">
      {unbroken(text)}
    </p>
  </section>
);
