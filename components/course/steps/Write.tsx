import { useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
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
import { versionId } from "@/lib/course/versions";
import { countWords, isLongEnough } from "@/lib/exam/words";
import type { CourseApi } from "../api";
import { Checklist } from "../Checklist";
import { workKey } from "../outbox";
import { StepClock } from "../StepClock";
import { saveText } from "../save-text";
import { stepNames } from "../step-names";
import { latestBefore, readTicks, useLatestVersion, useTicks, versionTexts, type Shown } from "../text-versions";
import { TextTrouble } from "../TextTrouble";
import { LastText, TICKS_KEPT, VersionsCompared, WriteAgain } from "../Versions";
import { Continue, StepTitle, type StepProps } from "./parts";

const forms = { 1: "A message", 2: "An article", 3: "Two opinions, then yours" };

type WriteStep = Extract<Step, { type: "write" }>;
type WriteProps = Omit<StepProps<WriteStep>, "onNext"> & {
  lessonId: string;
  /** The texts that the server had when it made the page, by step and version. */
  texts: Record<string, Draft>;
  storage: LearnerStorage;
  api: CourseApi["work"];
  /** The text or its way to the server has changed. `stuck`: it doesn't get there for now. */
  onDraft: (stuck: boolean) => void;
  /** The learner is here only for the text, before their run has come this far: the number of the step they go back to. */
  backTo: number | null;
  /** `enough`: the text is as long as the task asks for at least, so the task counts as done. */
  onNext: (enough: boolean) => void;
  onSkip: () => void;
};
const noText: Draft = { text: "", rev: 0, writer: null };

/** A writing task: the learner writes, then sees tips, a checklist and a model answer, and can write it again to compare. Not scored. */
export function Write(props: WriteProps) {
  const { step, lessonId, texts, storage } = props;
  const latest = useLatestVersion({ lesson: lessonId, step: step.id, texts }, storage);
  /** Null until the learner does something here: an emptied box would otherwise bring back the version before. */
  const [shown, setShown] = useState<Shown | null>(null);
  const version = shown?.version ?? latest;
  return <Version key={version} {...props} version={version} opened={shown} onShow={setShown} />;
}

/** One version of the text. `opened`: how the learner came to it on this page; null when it is where the page opened. */
function Version({ step, lessonId, texts, storage, api, onDraft, backTo, onNext, onSkip, version, opened, onShow }: WriteProps & {
  version: number;
  opened: Shown | null;
  onShow: (shown: Shown) => void;
}) {
  const id = versionId(step.id, version);
  const [draft, state] = useDraft(() => createDraft({ checkId: id, saved: texts[id] ?? noText, storage, api, key: workKey(lessonId, id) }));
  const [done, setDone] = useState(opened ? !opened.writing : false);
  const [empty, setEmpty] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const conflict = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  /** The page has moved on since it opened, so the focus moves too. */
  const [moved, setMoved] = useState(!!opened);
  useEffect(() => {
    if (done) result.current!.focus();
    else if (moved) box.current!.focus();
  }, [done, moved]);

  const text = state?.text ?? texts[id]?.text ?? "";
  const { notice = null, other = null, unsent = false } = state ?? {};
  const all = versionTexts({ lesson: lessonId, step: step.id, texts }, state && storage);
  all[version - 1] = text;
  /** The one to compare with; 0 when there is none. */
  const earlier = latestBefore(all, version);
  const enough = all.some((text) => isLongEnough(text, step));
  const [ticked, onTick] = useTicks(storage, lessonId, id, !!state);
  const [keptStuck, setKeptStuck] = useState<Record<string, boolean>>({});
  const stuck = !!notice || !!other || Object.values(keptStuck).some(Boolean);
  const tell = useEffectEvent(onDraft);
  useEffect(() => tell(stuck), [state, stuck]);
  useEffect(() => () => tell(false), []);

  function change(text: string) {
    onShow({ version, writing: true });
    draft.change(text);
  }
  function finish() {
    if (other) return conflict.current?.focus();
    setEmpty(!text.trim());
    if (!text.trim()) return box.current!.focus();
    draft.leave(); // sends it now, without waiting for a pause
    setDone(true);
    setMoved(true);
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
            Your text{version > 1 && `, version ${version}`}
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
        <>
          {earlier > 0 && (
            <LastText version={earlier} text={all[earlier - 1]} task={step} onCopy={state && !text.trim() ? () => { change(all[earlier - 1]); box.current!.focus(); } : null} />
          )}
          <TextBox ref={box} text={text} onChange={change} readOnly={!state} minWords={step.minWords} maxWords={step.maxWords} label={version > 1 ? `Your text, version ${version}` : undefined}>
            {/* Before the device has been read, there may be a text that isn't saved. */}
            <p className="text-muted">{state && saveText(unsent, stuck)}</p>
          </TextBox>
        </>
      )}
      <TextTrouble draft={draft} state={state} text={text} box={done ? result : box} conflict={conflict}>
        {empty && !text.trim() && <p>There is no text yet. Write a few sentences first{backTo || version > 1 ? "" : ", or skip this task for now"}.</p>}
      </TextTrouble>
      {Array.from({ length: version - 1 }, (_, i) => versionId(step.id, i + 1)).map((id, i) => (
        <Kept key={id} id={id} version={i + 1} saved={texts[id] ?? noText} quiet={!!notice} storage={storage} api={api} lessonId={lessonId} box={done ? result : box}
          onStuck={(is) => setKeptStuck((all) => (!!all[id] === is ? all : { ...all, [id]: is }))} />
      ))}
      {done ? (
        <>
          {earlier > 0 ? (
            <VersionsCompared texts={all} version={version} earlier={earlier} task={step} checklist={step.checklist}
              ticks={{ before: state ? readTicks(storage, lessonId, versionId(step.id, earlier)) : [], after: ticked }} />
          ) : (
            <Tips tips={tipsForWriting(text, step)} looked={checksMade(text, step)}>
              {checksLimit(true)}
            </Tips>
          )}
          <Checklist title="Check your text" items={step.checklist} ticked={ticked} onTick={onTick}>
            {TICKS_KEPT}
          </Checklist>
          <WriteAgain version={version} onClick={() => (other ? conflict.current?.focus() : onShow({ version: version + 1, writing: true }))} />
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
          {earlier > 0 && !text.trim() ? (
            <button type="button" onClick={() => onShow({ version: earlier, writing: false })} className="link cursor-pointer">
              Go back to version {earlier}
            </button>
          ) : (
            !backTo && version === 1 && (
              <button type="button" onClick={onSkip} className="link cursor-pointer">
                Skip this task for now
              </button>
            )
          )}
        </div>
      )}
    </>
  );
}

/** A version before the one on the page. It may still have to reach the server, or have been changed on another device. */
function Kept({ id, version, saved, quiet, storage, api, lessonId, box, onStuck }: Pick<WriteProps, "storage" | "api" | "lessonId"> & {
  id: string;
  version: number;
  saved: Draft;
  /** The page says already why texts aren't saved. */
  quiet: boolean;
  /** Gets the focus after a choice. */
  box: RefObject<HTMLElement | null>;
  onStuck: (stuck: boolean) => void;
}) {
  const [draft, state] = useDraft(() => createDraft({ checkId: id, saved, storage, api, key: workKey(lessonId, id) }));
  const conflict = useRef<HTMLHeadingElement>(null);
  const tell = useEffectEvent(onStuck);
  useEffect(() => tell(!!state?.notice || !!state?.other), [state]);
  return <TextTrouble draft={draft} state={state && quiet ? { ...state, notice: null } : state} text={state?.text ?? saved.text} box={box} conflict={conflict} name={`text, version ${version},`} />;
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
