import { useEffect, useRef, useState, type RefObject } from "react";
import { TextBox } from "@/components/check/TextBox";
import { checksMade, tipsForWriting, checksLimit } from "@/components/check/tip-text";
import { Tips } from "@/components/check/Tips";
import { wordsText } from "@/components/check/words-text";
import { unbroken } from "@/components/French";
import type { Step } from "@/content/course/steps";
import { versionId } from "@/lib/course/versions";
import { countWords, isLongEnough } from "@/lib/exam/words";
import { Checklist } from "../Checklist";
import { saveText } from "../save-text";
import { ModelAnswer } from "../steps/Write";
import { latestBefore, readTicks, useLatestVersion, useTicks, versionTexts, type Shown } from "../text-versions";
import { TextTrouble } from "../TextTrouble";
import { LastText, TICKS_KEPT, VersionsCompared, WriteAgain } from "../Versions";
import type { PartProps } from "./PaperPlayer";
import { MODEL } from "./words";
import { useTaskText } from "./WritingTasks";

type WrittenProps = PartProps & { step: Extract<Step, { type: "write" }> };

/** One task of a paper that has ended: its text stays as it was, and the learner can write it again as another version. */
export function Written(props: WrittenProps) {
  const { paper, step, texts, storage, nth } = props;
  const latest = useLatestVersion({ lesson: paper.id, step: step.id, texts, run: nth }, storage);
  /** Null until the learner does something here: an emptied box would otherwise bring back the version before. */
  const [shown, setShown] = useState<Shown | null>(null);
  const version = shown?.version ?? latest;
  return <Version key={version} {...props} version={version} opened={shown} onShow={setShown} />;
}

function Version({ step, version, opened, onShow, ...props }: WrittenProps & { version: number; opened: Shown | null; onShow: (shown: Shown) => void }) {
  const { paper, texts, storage, nth } = props;
  const name = versionId(step.id, version, nth);
  const [draft, state] = useTaskText(step, props, name);
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const conflict = useRef<HTMLHeadingElement>(null);
  const [empty, setEmpty] = useState(false);
  const writing = !!opened?.writing;
  // Not when the page opens: nothing has moved yet.
  const moved = !!opened;
  useEffect(() => {
    if (moved) (writing ? box : heading).current!.focus();
  }, [moved, writing]);

  const text = state?.text ?? texts[name]?.text ?? "";
  const all = versionTexts({ lesson: paper.id, step: step.id, texts, run: nth }, state && storage);
  all[version - 1] = text;
  /** The one to compare with; 0 when there is none. */
  const earlier = latestBefore(all, version);
  const [ticked, onTick] = useTicks(storage, paper.id, name, !!state);
  const id = `task-${step.id}`;
  const called = `text for task ${step.task}${version > 1 ? `, version ${version},` : ""}`;

  function finish() {
    if (state?.other) return conflict.current?.focus();
    setEmpty(!text.trim());
    if (!text.trim()) return box.current!.focus();
    draft.leave(); // sends it now, without waiting for a pause
    onShow({ version, writing: false });
  }
  const trouble = (
    <>
      <TextTrouble draft={draft} state={state} text={text} box={writing ? box : heading} conflict={conflict} name={called}>
        {writing && empty && !text.trim() && <p>There is no text yet. Write a few sentences first.</p>}
      </TextTrouble>
      {Array.from({ length: version - 1 }, (_, i) => (
        <Kept key={i} {...props} step={step} version={i + 1} box={writing ? box : heading} />
      ))}
    </>
  );
  return (
    <section aria-labelledby={id} className="grid gap-4 border-t-2 border-line pt-6">
      <h2 id={id} ref={heading} tabIndex={-1} className="text-2xl">
        Task {step.task}
        {version > 1 && `, version ${version}`}
      </h2>
      <p lang="fr" className="text-lg whitespace-pre-line">
        {unbroken(step.prompt)}
      </p>
      {writing ? (
        <>
          <p>There is no clock this time. In the exam the three tasks share 60 minutes. The result of the paper stays as it is.</p>
          {earlier > 0 && (
            <LastText version={earlier} text={all[earlier - 1]} task={step} onCopy={state && !text.trim() ? () => { draft.change(all[earlier - 1]); box.current!.focus(); } : null} />
          )}
          <TextBox ref={box} id={`text-${step.id}`} label={`Your text for task ${step.task}, version ${version}`} text={text} onChange={draft.change} readOnly={!state} minWords={step.minWords} maxWords={step.maxWords}>
            <p className="text-muted">{state && saveText(state.unsent, !!state.notice || !!state.other)}</p>
          </TextBox>
          {trouble}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button type="button" onClick={finish} disabled={!state} className="btn max-sm:w-full">
              I’m done with task {step.task}
            </button>
            {earlier > 0 && !text.trim() && (
              <button type="button" onClick={() => onShow({ version: earlier, writing: false })} className="link cursor-pointer">
                Go back to version {earlier}
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          {trouble}
          {text.trim() ? (
            <>
              <p lang="fr" className="note text-lg wrap-anywhere whitespace-pre-wrap">
                {text}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-x-5">
                <p className="text-muted">{wordsText(countWords(text))}. Not scored.</p>
                {version > 1 && (
                  <button type="button" onClick={() => onShow({ version, writing: true })} aria-describedby={id} className="link cursor-pointer">
                    Change this version
                  </button>
                )}
              </div>
              {version === 1 && !isLongEnough(text, step) && <p className="font-bold">Started, not done: the task asks for at least {step.minWords} words.</p>}
              {earlier > 0 ? (
                <VersionsCompared texts={all} version={version} earlier={earlier} task={step} checklist={step.checklist} of={id}
                  ticks={{ before: state ? readTicks(storage, paper.id, versionId(step.id, earlier, nth)) : [], after: ticked }} />
              ) : (
                <Tips tips={tipsForWriting(text, step)} looked={checksMade(text, step)} of={id}>
                  {checksLimit(true)}
                </Tips>
              )}
              <Checklist title={`Check your text for task ${step.task}`} items={step.checklist} ticked={ticked} onTick={onTick}>
                {TICKS_KEPT}
              </Checklist>
              <WriteAgain version={version} describedBy={id} onClick={() => (state?.other ? conflict.current?.focus() : onShow({ version: version + 1, writing: true }))} />
            </>
          ) : (
            <p className="note">There is no text for this task.</p>
          )}
          <ModelAnswer id={`model-${step.id}`} of={id} text={step.modelAnswer}>{`${MODEL} It shows one good way to do the task.`}</ModelAnswer>
        </>
      )}
    </section>
  );
}

/** A version before the one on the page. It may still have to reach the server, or have been changed on another device. */
function Kept({ step, version, box, ...props }: WrittenProps & { version: number; box: RefObject<HTMLElement | null> }) {
  const id = versionId(step.id, version, props.nth);
  const [draft, state] = useTaskText(step, props, id);
  const conflict = useRef<HTMLHeadingElement>(null);
  const text = state?.text ?? props.texts[id]?.text ?? "";
  return <TextTrouble draft={draft} state={state} text={text} box={box} conflict={conflict} name={`text for task ${step.task}, version ${version},`} />;
}
