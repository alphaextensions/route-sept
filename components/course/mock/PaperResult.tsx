import Link from "next/link";
import { useRef, useState } from "react";
import { SoundButton } from "@/components/check/SoundButton";
import type { KeptRecording } from "@/components/check/SpeakingQuestion";
import { checksMade, tipsForWriting, checksLimit } from "@/components/check/tip-text";
import { Tips } from "@/components/check/Tips";
import { wordsText } from "@/components/check/words-text";
import { unbroken, withFrench } from "@/components/French";
import { OptionList } from "@/components/test-runner/OptionList";
import type { Notice } from "@/components/test-runner/attempt-session";
import type { Step } from "@/content/course/steps";
import { shuffled } from "@/lib/course/answers";
import { languagesOf } from "@/lib/course/language";
import { byThird, type NextModule } from "@/lib/course/mocks";
import type { Answers } from "@/lib/course/progress";
import type { Result } from "@/lib/course/result";
import { countWords, isLongEnough } from "@/lib/exam/words";
import { Checklist } from "../Checklist";
import { LessonText } from "../LessonText";
import { ReportProblem } from "../ReportProblem";
import { SaveNotice } from "../SaveNotice";
import { TextTrouble } from "../TextTrouble";
import { questionLang, questionText, ReadingText, Script } from "../Script";
import { ModelAnswer } from "../steps/Write";
import type { PaperRun } from "./paper-run";
import type { PartProps } from "./PaperPlayer";
import { EXCHANGE, INVENTED, MODEL, NO_LEVEL, WHY_NO_LEVEL } from "./words";
import { useTaskText } from "./WritingTasks";

/** What comes of a paper. Never a score in exam points or a level. */
export function PaperResult(props: PartProps & {
  answers: Answers;
  /** Of this sitting, and of the best one. */
  result: Result;
  best: Result | null;
  modules: NextModule[];
  /** What this device knows of the sitting. Null when it was on another one. */
  run: PaperRun | null;
  /** A sitting ended here too, after the one that counts. */
  elsewhere: boolean;
  recordings: Record<string, KeptRecording>;
  restarting: boolean;
  restartNotice: Notice | null;
  onRestart: () => void;
}) {
  const { paper, answers, result, best, modules, run, elsewhere, recordings, restarting, restartNotice, onRestart } = props;
  const { steps, skill } = paper;
  const marked = result.marked > 0;
  const empty = steps.filter(({ id }) => !answers[id]).length;
  const tasks = steps.filter(({ id }) => answers[id]?.right).length;
  return (
    <>
      <section aria-labelledby="result" className="panel grid gap-4 p-6 sm:p-8">
        <h2 id="result" tabIndex={-1} className="text-3xl">
          {marked ? `${result.firstRight} of ${result.marked} right` : `${tasks} of ${steps.length} tasks done`}
        </h2>
        {elsewhere && <p className="note">You also finished this paper on another device. The first one to end counts, so this is its result.</p>}
        {run?.timeUp && <p className="font-bold">The time ran out, so the paper ended with the {marked ? "answers" : "texts"} you had.</p>}
        {run?.extra && <p>You had {run.extra}% extra time.</p>}
        {marked && (
          <>
            <ul className="grid gap-3 text-lg">
              {byThird(steps, answers, modules).map(({ name, first, last, right, total, most, next }) => (
                <li key={name}>
                  {name}, questions {first} to {last}:{" "}
                  <strong>
                    {right} of {total}
                  </strong>
                  <span className="block text-base text-muted">
                    {next ? (
                      <>
                        To work on this, go over{" "}
                        <Link href={`/learn/${next.id}-l1`} prefetch={false} className="font-bold text-spruce underline underline-offset-4">
                          module {next.number}, {withFrench(next.title)}
                        </Link>
                        .
                      </>
                    ) : !most ? (
                      "Read why the wrong ones were wrong, below."
                    ) : (
                      right < total ? "Most were right, so nothing to go over here. Read why the others were wrong." : "All were right, so nothing to go over here."
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {empty > 0 && <p>{empty === 1 ? "1 question had" : `${empty} questions had`} no answer. In the exam, a wrong answer costs nothing, so always choose one.</p>}
            {best && best.firstRight > result.firstRight && (
              <p>
                Your best so far: {best.firstRight} of {best.marked}.
              </p>
            )}
          </>
        )}
        <p>{NO_LEVEL}</p>
        {marked && <p>{WHY_NO_LEVEL}</p>}
        <p className="text-muted">{INVENTED}</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href={`/learn/${paper.mockId}`} prefetch={false} className="btn max-sm:w-full">
            See the four papers
          </Link>
          <button type="button" onClick={onRestart} aria-disabled={restarting} className="btn btn-quiet max-sm:w-full">
            {restarting ? "One moment…" : "Take this paper again"}
          </button>
        </div>
        <div role="status" className="empty:sr-only">
          {restartNotice && <SaveNotice notice={restartNotice} work="Your result is" />}
        </div>
      </section>
      {marked ? (
        <section aria-labelledby="questions" className="grid gap-3">
          <h2 id="questions" className="text-2xl">
            Every question, with its explanation
          </h2>
          <ol className="grid gap-2">
            {steps.map((step, i) => (step.type === "listen" || step.type === "read") && <Question key={step.id} {...props} step={step} number={i + 1} />)}
          </ol>
        </section>
      ) : (
        steps.map((step) =>
          step.type === "write" ? (
            <Written key={step.id} {...props} step={step} />
          ) : (
            step.type === "speak" && <Spoken key={step.id} step={step} did={!!answers[step.id]?.right} recording={recordings[step.id]} />
          ),
        )
      )}
      {skill === "speaking" && <p className="text-muted">Your recordings are gone when you leave or reload this page.</p>}
    </>
  );
}

/** Opened only when asked: 39 long texts at once would be hard to find a way through. */
function Question({ step, number, answers, run, seed, api }: Parameters<typeof PaperResult>[0] & { step: Extract<Step, { type: "listen" | "read" }>; number: number }) {
  const [open, setOpen] = useState(false);
  const answer = answers[step.id];
  const shown = shuffled(step.options, `${seed} ${step.id}`);
  const chosen = run?.choices[step.id];
  const id = `question-${step.id}`;
  return (
    <li>
      <details className="panel px-4 sm:px-5" onToggle={({ currentTarget }) => setOpen(currentTarget.open)}>
        <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 font-bold">
          <span>Question {number}</span>
          <span className={answer?.right ? "text-spruce" : "text-muted"}>{answer ? (answer.right ? "Right" : "Not right") : "No answer"}</span>
        </summary>
        {open && (
          <div className="grid gap-4 border-t-2 border-line py-4">
            {step.type === "listen" ? <Script lines={step.script} why={step.why} /> : <ReadingText text={step.text} why={step.why} />}
            <h3 id={id} lang={questionLang(step.question)} className="font-display text-xl font-extrabold">
              {questionText(step.question)}
            </h3>
            <OptionList
              name={id}
              labelledBy={id}
              options={shown}
              languages={languagesOf(shown)}
              chosen={chosen === undefined ? null : shown.indexOf(step.options[chosen])}
              onChoose={() => {}}
              right={shown.indexOf(step.options[0])}
            />
            <p>
              <LessonText>{step.why}</LessonText>
            </p>
            <ReportProblem onReport={(note) => api.report(step.id, note)} />
          </div>
        )}
      </details>
    </li>
  );
}

function Written({ step, ...props }: PartProps & { step: Extract<Step, { type: "write" }> }) {
  const [draft, state] = useTaskText(step, props);
  const heading = useRef<HTMLHeadingElement>(null);
  const conflict = useRef<HTMLHeadingElement>(null);
  const text = state?.text ?? props.texts[step.id]?.text ?? "";
  const id = `task-${step.id}`;
  return (
    <section aria-labelledby={id} className="grid gap-4 border-t-2 border-line pt-6">
      <h2 id={id} ref={heading} tabIndex={-1} className="text-2xl">
        Task {step.task}
      </h2>
      <p lang="fr" className="text-lg whitespace-pre-line">
        {unbroken(step.prompt)}
      </p>
      <TextTrouble draft={draft} state={state} text={text} box={heading} conflict={conflict} name={`text for task ${step.task}`} />
      {text.trim() ? (
        <>
          <p lang="fr" className="note text-lg wrap-anywhere whitespace-pre-wrap">
            {text}
          </p>
          <p className="text-muted">{wordsText(countWords(text))}. Not scored.</p>
          {!isLongEnough(text, step) && <p className="font-bold">Started, not done: the task asks for at least {step.minWords} words.</p>}
          <Tips tips={tipsForWriting(text, step)} looked={checksMade(text, step)} of={id}>
            {checksLimit(true)}
          </Tips>
          <Checklist title={`Check your text for task ${step.task}`} items={step.checklist} />
        </>
      ) : (
        <p className="note">There is no text for this task.</p>
      )}
      <ModelAnswer id={`model-${step.id}`} of={id} text={step.modelAnswer}>{`${MODEL} It shows one good way to do the task.`}</ModelAnswer>
    </section>
  );
}

function Spoken({ step, did, recording }: { step: Extract<Step, { type: "speak" }>; did: boolean; recording?: KeptRecording }) {
  const [failed, setFailed] = useState(false);
  const id = `task-${step.id}`;
  return (
    <section aria-labelledby={id} className="grid gap-4 border-t-2 border-line pt-6">
      <h2 id={id} className="text-2xl">
        Task {step.task}
      </h2>
      <p lang="fr" className="text-lg whitespace-pre-line">
        {unbroken(step.prompt)}
      </p>
      {recording ? (
        <div>
          <SoundButton src={recording.url} label={`Play my recording of task ${step.task}`} onFail={setFailed} />
          <p role="status" className="empty:sr-only">
            {failed && "The sound didn’t play. You can try again."}
          </p>
        </div>
      ) : (
        <p className="note">{did ? "There is no recording of this task on this page. You can still go through the list from memory." : "You skipped this task."}</p>
      )}
      {did && step.checklist && (
        <Checklist title={`Check your answer to task ${step.task}`} items={step.checklist}>
          Play your recording and tick what you hear. This list isn’t saved.
        </Checklist>
      )}
      <section aria-labelledby={`${id} ideas-${step.id}`} className="grid gap-2">
        <h3 id={`ideas-${step.id}`} className="font-bold">
          Ideas you could use
        </h3>
        <ul className="grid list-disc gap-1.5 pl-5">
          {step.ideas.map((idea) => (
            <li key={idea}>
              <LessonText>{idea}</LessonText>
            </li>
          ))}
        </ul>
      </section>
      <ModelAnswer id={`model-${step.id}`} of={id} text={step.modelAnswer}>{step.task === 2 ? EXCHANGE : `${MODEL} Yours can be different: compare the ideas.`}</ModelAnswer>
    </section>
  );
}
