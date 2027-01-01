import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { createDraft, type DraftState } from "@/components/check/draft";
import { TextBox } from "@/components/check/TextBox";
import { useDraft } from "@/components/check/use-draft";
import { unbroken } from "@/components/French";
import { readObject } from "@/components/test-runner/learner-storage";
import type { Step } from "@/content/course/steps";
import { readVersionId, stepOfVersion } from "@/lib/course/versions";
import { workKey } from "../outbox";
import { saveText } from "../save-text";
import { MainAction } from "../steps/parts";
import { useLaterVersions } from "../text-versions";
import { TextTrouble } from "../TextTrouble";
import type { PaperRun } from "./paper-run";
import type { PartProps } from "./PaperPlayer";
import { noText } from "./words";

type WriteStep = Extract<Step, { type: "write" }>;

/** The learner's text of one task, kept on the device and sent as in a lesson. What keeps several tasks on the page from being sent is said at the first one only. */
export function useTaskText(step: Step, { paper, texts, storage, api, troubles, onText }: PartProps, id = step.id) {
  const draft = useDraft(() => createDraft({ checkId: id, saved: texts[id] ?? noText, storage, api: api.work, key: workKey(paper.id, id) }));
  const [actions, state] = draft;
  const tell = useEffectEvent((state: DraftState | null) => onText(id, state));
  useEffect(() => tell(state), [state]);
  useEffect(() => () => tell(null), []);
  const place = (id: string) => paper.steps.findIndex((step) => step.id === stepOfVersion(id));
  const order = (other: string) => place(other) - place(id) || (other < id ? -1 : 1);
  const said = !!state?.notice && Object.keys(troubles).some((other) => other !== id && order(other) < 0 && troubles[other]?.notice === state.notice);
  return [actions, said ? { ...state!, notice: null } : state] as const;
}

/** On the start page: what the learner wrote before, every version as it is now, because a new sitting empties them. */
export function OldTexts(props: PartProps & { step: WriteStep }) {
  const { paper, step, texts, storage } = props;
  const later = useLaterVersions({ lesson: paper.id, step: step.id, texts }, storage);
  return [step.id, ...later].map((id) => <OldText key={id} {...props} id={id} />);
}
/** Nothing when there is no text. */
function OldText({ step, id, ...props }: PartProps & { step: WriteStep; id: string }) {
  const [draft, state] = useTaskText(step, props, id);
  const { version } = readVersionId(id);
  const summary = useRef<HTMLElement>(null);
  const conflict = useRef<HTMLHeadingElement>(null);
  const text = state?.text ?? props.texts[id]?.text ?? "";
  const name = `text for task ${step.task}${version > 1 ? `, version ${version},` : ""}`;
  const shown = !!text.trim() || !!state?.other;
  if (!shown && !state?.notice) return null;
  return (
    <>
      {shown && <details className="note">
        <summary ref={summary} id={`task-${id}`} className="flex min-h-11 cursor-pointer items-center font-bold">
          Your {name} is emptied when you start. Copy it first if you want to keep it.
        </summary>
        <p lang="fr" className="pt-2 wrap-anywhere whitespace-pre-wrap">
          {text}
        </p>
      </details>}
      <TextTrouble draft={draft} state={state} text={text} box={summary} conflict={conflict} name={name} />
    </>
  );
}

/** Three tasks and one clock. */
export function WritingTasks(props: PartProps & { run: PaperRun; onEnd: () => void }) {
  const { paper, sitting, run, storage, onEnd } = props;
  const [finishing, setFinishing] = useState<number | null>(null);
  const { position } = run;
  const last = position === paper.steps.length - 1;
  const isEmpty = (step: string) => !(readObject(storage, workKey(paper.id, step)) as { text?: string }).text?.trim();
  return (
    <>
      <nav aria-label="Tasks" className="flex flex-wrap gap-2">
        {paper.steps.map(({ id }, i) => (
          <button key={id} type="button" onClick={() => sitting.goTo(i)} aria-current={i === position ? "step" : undefined} className={`btn ${i === position ? "" : "btn-quiet"} px-4`}>
            Task {i + 1}
          </button>
        ))}
      </nav>
      <Task key={`${run.run} ${position}`} {...props} step={paper.steps[position] as WriteStep} />
      <MainAction>
        <button
          type="button"
          onClick={() => (last ? setFinishing(paper.steps.filter(({ id }) => isEmpty(id)).length) : sitting.goTo(position + 1))}
          className="btn max-sm:w-full sm:min-w-40"
        >
          {last ? "Finish the paper" : `Go on to task ${position + 2}`}
        </button>
      </MainAction>
      {finishing !== null && (
        <ConfirmDialog title="Finish the paper?" stay="Keep writing" goOn="Finish" onStay={() => setFinishing(null)} onGoOn={onEnd}>
          <p className="mt-3">
            {finishing === 0 ? "You can’t change your texts after this." : `${finishing === 1 ? "1 task has" : `${finishing} tasks have`} no text yet. In the exam, write something for every task.`}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

function Task({ step, ...props }: PartProps & { step: WriteStep }) {
  const [draft, state] = useTaskText(step, props);
  const box = useRef<HTMLTextAreaElement>(null);
  const conflict = useRef<HTMLHeadingElement>(null);
  const text = state?.text ?? props.texts[step.id]?.text ?? "";
  return (
    <>
      <h2 tabIndex={-1} className="text-2xl">
        Task {step.task}
      </h2>
      {/* On a wide screen what to answer stays beside the text: the documents of task 3 are long. */}
      <div className="beside grid gap-6">
        <p lang="fr" className="note self-start py-4 text-lg leading-relaxed whitespace-pre-line">
          {unbroken(step.prompt)}
        </p>
        <TextBox ref={box} text={text} onChange={draft.change} readOnly={!state} minWords={step.minWords} maxWords={step.maxWords}>
          <p className="text-muted">{state && saveText(state.unsent, !!state.notice || !!state.other)}</p>
        </TextBox>
      </div>
      <TextTrouble draft={draft} state={state} text={text} box={box} conflict={conflict} />
    </>
  );
}
