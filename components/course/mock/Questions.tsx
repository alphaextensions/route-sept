import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { OptionList } from "@/components/test-runner/OptionList";
import type { Step } from "@/content/course/steps";
import { shuffled } from "@/lib/course/answers";
import { languagesOf } from "@/lib/course/language";
import { questionLang, questionText, ReadingText, Script } from "../Script";
import { useVoice } from "../SpeakButton";
import { speaker } from "../speak-text";
import { MainAction } from "../steps/parts";
import type { PaperRun } from "./paper-run";
import type { PartProps } from "./PaperPlayer";

type Question = Extract<Step, { type: "listen" | "read" }>;
type QuestionsProps = PartProps & { run: PaperRun; onEnd: () => void };

/** The options in this learner's order. What is kept is the option's place in the file. */
function Choices({ step, labelledBy, seed, run, onChoose }: { step: Question; labelledBy: string; seed: string; run: PaperRun; onChoose: (option: number) => void }) {
  const shown = shuffled(step.options, `${seed} ${step.id}`);
  const chosen = run.choices[step.id];
  return (
    <OptionList
      name={step.id}
      labelledBy={labelledBy}
      options={shown}
      languages={languagesOf(shown)}
      chosen={chosen === undefined ? null : shown.indexOf(step.options[chosen])}
      onChoose={(position) => onChoose(step.options.indexOf(shown[position]))}
    />
  );
}

const Heading = ({ position, count }: { position: number; count: number }) => (
  <div className="grid gap-2">
    <h2 tabIndex={-1} className="text-2xl">
      Question {position + 1} of {count}
    </h2>
    <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full bg-text" style={{ width: `${((position + 1) / count) * 100}%` }} />
    </div>
  </div>
);

export function ListeningQuestions(props: QuestionsProps) {
  const step = props.paper.steps[props.run.position] as Extract<Step, { type: "listen" }>;
  return <Listening key={`${props.run.run} ${step.id}`} {...props} step={step} />;
}

/** One recording, played once. The question is asked after it, and there is no way back. */
function Listening({ paper, seed, sitting, run, onEnd, step }: QuestionsProps & { step: Extract<Step, { type: "listen" }> }) {
  const voice = useVoice();
  // Played before a reload: it doesn't play again, so its question is there.
  const [heard, setHeard] = useState(() => run.played.includes(step.id));
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const empty = paper.steps.filter(({ id }) => run.choices[id] === undefined).length;
  const question = useRef<HTMLHeadingElement>(null);
  const last = run.position === paper.steps.length - 1;
  const noVoice = voice === "no" && !heard;
  const open = heard || noVoice || reading;

  async function play() {
    if (playing || heard) return;
    setFailed(false);
    setPlaying(true);
    sitting.play(step.id);
    const outcome = await speaker.speak(step.script);
    setPlaying(false);
    if (outcome === "failed") {
      sitting.giveBack(step.id);
      return setFailed(true);
    }
    // The learner has gone, or the time is up.
    if (outcome === "stopped") return;
    setHeard(true);
    // The focus moves once the question has been asked, or a screen reader would read it at the same time.
    if (questionLang(step.question) && (await speaker.speak([{ text: step.question }])) === "stopped") return;
    question.current?.focus();
  }
  useEffect(() => {
    if (reading) question.current?.focus();
  }, [reading]);

  return (
    <>
      <Heading position={run.position} count={paper.steps.length} />
      {noVoice || reading ? (
        <div className="grid gap-3">
          <p>{noVoice ? "This device has no French voice, so here is the text to read instead. The exam has no text." : "Here is the text, because the sound didn’t play. The exam has no text."}</p>
          <Script lines={step.script} />
        </div>
      ) : (
        <div className="grid gap-3">
          <div>
            <button type="button" onClick={() => void play()} aria-disabled={playing || heard} className="btn gap-2 aria-disabled:cursor-default aria-disabled:opacity-60 max-sm:w-full">
              <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden="true">
                <path d="M8 5v14l11-7z" />
              </svg>
              Play the recording
            </button>
          </div>
          <p className="text-muted">{heard ? "It was played, and doesn’t play again." : playing ? "It plays once. The question comes after it." : "It plays once, so read the four answers first."}</p>
          <div role="status" className="empty:sr-only">
            {failed && <p>The sound didn’t play. Check the volume and try again, or go on with the text.</p>}
          </div>
          {failed && (
            <div>
              <button type="button" onClick={() => setReading(true)} className="link cursor-pointer">
                Show the text instead
              </button>
            </div>
          )}
        </div>
      )}
      <h3 ref={question} id="question" tabIndex={-1} lang={open ? questionLang(step.question) : undefined} className={`scroll-mt-6 font-display text-xl font-extrabold ${open ? "" : "text-muted"}`}>
        {open ? questionText(step.question) : "Four possible answers. The question comes after the recording."}
      </h3>
      <Choices step={step} labelledBy="question" seed={seed} run={run} onChoose={(option) => sitting.choose(step.id, option)} />
      {open && (
        <>
          {run.choices[step.id] === undefined && <p className="text-muted">No answer yet. Always choose one: a wrong answer costs nothing, and you can’t come back.</p>}
          <MainAction>
            <button type="button" onClick={() => (last ? onEnd() : sitting.goTo(run.position + 1))} className="btn max-sm:w-full sm:min-w-40">
              {last ? "Finish the paper" : "Next question"}
            </button>
          </MainAction>
        </>
      )}
      {!last && (
        <div className="border-t-2 border-line pt-3">
          <button type="button" onClick={() => setFinishing(true)} className="link cursor-pointer">
            Finish the paper now
          </button>
        </div>
      )}
      {finishing && (
        <ConfirmDialog title="Finish the paper?" stay="Keep listening" goOn="Finish" onStay={() => setFinishing(false)} onGoOn={onEnd}>
          <p className="mt-3">
            {empty === 1 ? "1 question has" : `${empty} questions have`} no answer, and will count as wrong. You can’t go on with this paper after this.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

/** One text and question at a time, with a way to every other one. */
export function ReadingQuestions({ paper: { steps }, seed, sitting, run, onEnd }: QuestionsProps) {
  const [finishing, setFinishing] = useState(false);
  const { position } = run;
  const step = steps[position] as Extract<Step, { type: "read" }>;
  const empty = steps.filter(({ id }) => run.choices[id] === undefined).length;
  const last = position === steps.length - 1;
  return (
    <>
      <Heading position={position} count={steps.length} />
      <div key={step.id} className="grid gap-5">
        <div className="grid gap-2">
          <p className="font-bold text-muted">{step.kind}</p>
          <ReadingText text={step.text} />
        </div>
        <h3 id="question" lang={questionLang(step.question)} className="font-display text-xl font-extrabold">
          {questionText(step.question)}
        </h3>
        <Choices step={step} labelledBy="question" seed={seed} run={run} onChoose={(option) => sitting.choose(step.id, option)} />
      </div>
      <div className="step-row flex flex-wrap items-center gap-3">
        <MainAction>
          <button type="button" onClick={() => (last ? setFinishing(true) : sitting.goTo(position + 1))} className="btn max-sm:w-full sm:min-w-40">
            {last ? "Finish the paper" : "Next question"}
          </button>
        </MainAction>
        {position > 0 && (
          <button type="button" onClick={() => sitting.goTo(position - 1)} className="btn btn-quiet max-sm:w-full">
            Previous question
          </button>
        )}
      </div>
      <nav aria-label="All the questions" className="grid gap-3 border-t-2 border-line pt-4">
        <p className="text-muted">{empty === 0 ? "Every question has an answer." : `${empty} without an answer.`} Go to a question:</p>
        <ol className="flex flex-wrap gap-2">
          {steps.map(({ id }, i) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => sitting.goTo(i)}
                aria-current={i === position ? "step" : undefined}
                className={`grid size-11 cursor-pointer place-items-center rounded-lg border-2 font-bold tabular-nums ${run.choices[id] !== undefined ? "border-spruce bg-spruce text-on-spruce forced-colors:forced-color-adjust-none forced-colors:border-[Highlight] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]" : "border-control"} ${i === position ? "underline decoration-2 underline-offset-4" : ""}`}
              >
                <span aria-hidden="true">{i + 1}</span>
                <span className="sr-only">Question {i + 1}{run.choices[id] !== undefined ? ", answered" : ", no answer"}</span>
              </button>
            </li>
          ))}
        </ol>
        {!last && (
          <div>
            <button type="button" onClick={() => setFinishing(true)} className="link cursor-pointer">
              Finish the paper now
            </button>
          </div>
        )}
      </nav>
      {finishing && (
        <ConfirmDialog title="Finish the paper?" stay="Keep working" goOn="Finish" onStay={() => setFinishing(false)} onGoOn={onEnd}>
          <p className="mt-3">
            {empty === 0
              ? "Every question has an answer. You can’t change them after this."
              : `${empty === 1 ? "1 question has" : `${empty} questions have`} no answer. A wrong answer costs nothing, so choose one for each before you finish.`}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
