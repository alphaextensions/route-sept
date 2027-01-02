"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { createDraft, type DraftState } from "@/components/check/draft";
import type { KeptRecording } from "@/components/check/SpeakingQuestion";
import { ExtraTimeNote } from "@/components/ExtraTimeNote";
import { Clock } from "@/components/test-runner/Clock";
import { learnerStorage, readObject } from "@/components/test-runner/learner-storage";
import { PlaceContext } from "@/components/test-runner/place";
import { isMarked, isTask } from "@/content/course/steps";
import { minutesText } from "@/lib/course/time";
import { isLongEnough } from "@/lib/exam/words";
import { withExtra } from "@/lib/exam/extra-time";
import { withText } from "@/lib/exam/level-range-text";
import { createCourseApi } from "../api";
import { createLessonSession } from "../lesson-session";
import { isLost, emptyOutbox, workKey } from "../outbox";
import { SaveNotice } from "../SaveNotice";
import { skillNames } from "../skills";
import { speaker } from "../speak-text";
import { MainAction } from "../steps/parts";
import { forgetTicks, laterVersions } from "../text-versions";
import { createCourseOutbox, UnsentNotice } from "../UnsentWork";
import { answersOf, createPaperRun, isResultOf } from "./paper-run";
import { PaperResult } from "./PaperResult";
import { ListeningQuestions, ReadingQuestions } from "./Questions";
import { SpeakingTasks } from "./SpeakingTasks";
import { VoiceCheck } from "../VoiceCheck";
import { HOW, INVENTED, NO_LEVEL, NO_VOICE, noText, RANGE_COMES, type PaperProps } from "./words";
import { OldTexts, WritingTasks } from "./WritingTasks";

/** How long a warning of the clock stays in sight. */
const WARNING_MS = 15_000;

/** One paper of a mock exam: its start, the paper itself against its clock, and what comes of it. */
export function PaperPlayer({ userId, seed, paper, saved, texts, extra, modules, withReplies, level }: PaperProps) {
  const { id, skill, steps, title, mockId } = paper;
  const [api] = useState(() => createCourseApi(userId, id));
  const [storage] = useState(() => learnerStorage(userId));
  const [session] = useState(() =>
    createLessonSession({
      lessonId: id, steps: steps.length, markedIds: steps.filter(isMarked).map((step) => step.id),
      taskIds: steps.filter(isTask).map((step) => step.id), saved, storage, api: api.session, oneSitting: true,
    }),
  );
  const [atFirst] = useState(session.getState);
  const state = useSyncExternalStore(session.subscribe, session.getState, () => atFirst);
  const [sitting] = useState(() => createPaperRun({ paper: id, steps: steps.length, storage }));
  const stored = useSyncExternalStore(sitting.subscribe, sitting.getState, () => null);
  const [outbox] = useState(() => createCourseOutbox(userId));
  const left = useSyncExternalStore(outbox.subscribe, outbox.getState, () => emptyOutbox);
  /** By task. They live as long as this page does. */
  const [recordings, setRecordings] = useState<Record<string, KeptRecording>>({});
  const [warning, setWarning] = useState("");
  const [troubles, setTroubles] = useState<Troubles>({});
  function onText(step: string, state: DraftState | null) {
    outbox.look();
    const { notice = null, other = null } = state ?? {};
    setTroubles((all) => (all[step]?.notice === notice && all[step]?.other === other ? all : { ...all, [step]: { notice, other } }));
  }

  const run = stored?.run === state.run ? stored : null;
  const phase = state.done ? "result" : run ? "paper" : "start";

  function end(timeUp: boolean) {
    if (state.done) return;
    const { choices, asText } = sitting.getState()!;
    sitting.end(timeUp);
    const written = (step: string) => ((readObject(storage, workKey(id, step)) as { text?: string }).text ?? texts[step]?.text ?? "").trim();
    // As in the lessons, a text is done when it is as long as the task asks for at least.
    const texted = steps.flatMap((step) => (step.type === "write" ? [[step.id, isLongEnough(written(step.id), step) ? 0 : 1]] : []));
    session.finish(answersOf(steps, skill === "writing" ? Object.fromEntries(texted) : choices), asText);
  }
  const checkTime = useEffectEvent(() => {
    if (phase === "paper" && sitting.isOver()) end(true);
  });

  // The time may have run out while the page was closed. The clock wouldn't notice: it was at 0 from the start.
  useEffect(() => checkTime(), [phase, run?.endsAt]);
  /** A link to one task's text, from the note that says that it was changed on two devices. */
  const followLink = useEffectEvent(() => {
    const at = steps.findIndex(({ id }) => `#${id}` === location.hash);
    if (at < 0 || !state.started) return;
    history.replaceState(history.state, "", location.pathname);
    if (phase === "paper" && skill === "writing") sitting.goTo(at);
    else document.getElementById(`task-${steps[at].id}`)?.focus();
  });
  useEffect(() => {
    followLink();
    addEventListener("hashchange", followLink);
    return () => removeEventListener("hashchange", followLink);
  }, [state.started]);

  // The server works the level out, so once it has the answers of a paper that ended here, the page is asked for again.
  const router = useRouter();
  const withRange = skill === "listening" || skill === "reading";
  const assisted = skill === "listening" ? withText(state.asText.length, steps.length) : null;
  const needsLevel = withRange && !assisted && state.started && state.done && !state.unsaved && level?.run !== state.run;
  useEffect(() => {
    if (needsLevel) router.refresh();
  }, [needsLevel, router]);

  function forget() {
    Object.values(recordings).forEach(({ release }) => release());
    setRecordings({});
  }
  // The browser may keep the page and bring it back. Nothing recorded may be kept with it.
  const onGone = useEffectEvent(forget);
  useEffect(() => {
    session.start();
    sitting.refresh();
    outbox.start({ lesson: id, step: null });
    const onStorage = () => {
      session.refresh();
      sitting.refresh();
      outbox.look();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") session.refresh();
    };
    const onLeave = () => {
      speaker.stop();
      onGone();
    };
    addEventListener("storage", onStorage);
    addEventListener("pagehide", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      removeEventListener("storage", onStorage);
      removeEventListener("pagehide", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      speaker.stop();
      session.stop();
      outbox.stop();
    };
  }, [session, sitting, outbox, id]);
  useEffect(() => () => onGone(), []);
  useEffect(() => {
    if (!warning) return;
    const timer = setTimeout(() => setWarning(""), WARNING_MS);
    return () => clearTimeout(timer);
  }, [warning]);

  // Each part of the page starts at its top. Not when the page opens, where nothing has moved yet.
  const screen = useRef<HTMLDivElement>(null);
  const shown = useRef<string>(null);
  const place = `${state.run} ${phase} ${phase === "paper" ? run!.position : ""}`;
  useEffect(() => {
    if (!state.started) return;
    if (shown.current !== null && shown.current !== place) {
      scrollTo(0, 0);
      screen.current!.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    }
    shown.current = place;
    return () => speaker.stop();
  }, [state.started, place]);

  function begin() {
    if (skill === "writing") {
      // A new sitting starts with empty pages. Versions that another device wrote after an earlier sitting may be unknown here: their names keep them out of this one.
      for (const step of steps.flatMap((step) => [step.id, ...laterVersions({ lesson: id, step: step.id, texts }, storage)])) {
        forgetTicks(storage, id, step);
        // The other text may have come after the page did.
        const other = troubles[step]?.other;
        const draft = createDraft({ checkId: step, saved: other ? { ...other, writer: null } : (texts[step] ?? noText), storage, api: api.work, key: workKey(id, step) });
        draft.start();
        // The learner has just seen both and agreed to empty them.
        if (draft.getState().other) draft.choose("mine");
        if (draft.text()) draft.change("");
        draft.stop();
      }
    }
    sitting.begin(state.run, skill === "speaking" ? null : withExtra(paper.minutes * 60, extra), extra);
  }

  const props = { paper, seed: `${seed} ${id}`, storage, texts, api, sitting, troubles, onText, nth: state.run };
  // The start and the result say themselves what each text of this paper waits for.
  const elsewhere = phase === "paper" ? left.items : left.items.filter((item) => item.lesson !== id || item.step === null || isLost(item));
  const own = run && isResultOf(run, steps, state.answers) ? run : null;
  const notice = state.notice;
  return (
    <PlaceContext value={{ home: `/learn/${id}`, stillRunning: "", lastButton: "", done: "", ready: { text: "", link: "" }, after: () => "/learn" }}>
      <main className="lesson mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 pt-3 pb-10">
        {/* The clock stays in sight, unless the screen is so low that it would cover the text. */}
        <header className={phase === "paper" && run!.endsAt !== null ? "paper-clock" : undefined}>
          {phase !== "paper" && (
            <Link href={`/learn/${mockId}`} prefetch={false} className="link">
              {title}
            </Link>
          )}
          <div className={phase === "paper" ? "flex flex-wrap items-center justify-between gap-x-4 gap-y-2" : ""}>
            <h1 className="text-xl sm:text-2xl">
              {title}: {skillNames[skill].toLowerCase()}
            </h1>
            {phase === "paper" && run!.endsAt !== null && (
              <Clock deadline={run!.endsAt} now={Date.now} onWarning={setWarning} onEnd={() => end(true)} />
            )}
          </div>
          {phase === "paper" && (
            <p role="status" className="font-bold text-maple empty:sr-only">
              {warning}
            </p>
          )}
        </header>
        <UnsentNotice outbox={outbox} items={elsewhere} hide={!!notice}>
          {phase === "result" && notice && <SaveNotice notice={notice} work="Your result is" />}
        </UnsentNotice>
        <div ref={screen} inert={!state.started} className="flex flex-col gap-6">
          {phase === "start" ? (
            <Start {...props} extra={extra} withReplies={withReplies} onBegin={begin} />
          ) : phase === "result" ? (
            <PaperResult
              {...props}
              modules={modules}
              level={assisted ?? (level?.run === state.run ? level.range : null)}
              answers={state.answers}
              result={state.result}
              best={state.best}
              run={own}
              elsewhere={!!run?.ended && !own}
              recordings={recordings}
              restarting={state.restarting}
              restartNotice={state.restartNotice}
              onRestart={() => {
                forget();
                void session.restart();
              }}
            />
          ) : skill === "listening" ? (
            <ListeningQuestions {...props} run={run!} onEnd={() => end(false)} />
          ) : skill === "reading" ? (
            <ReadingQuestions {...props} run={run!} onEnd={() => end(false)} />
          ) : skill === "writing" ? (
            <WritingTasks {...props} run={run!} onEnd={() => end(false)} />
          ) : (
            <SpeakingTasks
              {...props}
              run={run!}
              onKeep={(step, recording) => setRecordings((all) => ({ ...all, [step]: recording }))}
              onEnd={() => end(false)}
            />
          )}
        </div>
      </main>
    </PlaceContext>
  );
}
/** Why the server lacks a text, and another device's text to choose between, by task. Only of the tasks on the page. */
type Troubles = Record<string, Pick<DraftState, "notice" | "other">>;
export type PartProps = Pick<PaperProps, "paper" | "seed" | "texts"> & {
  storage: ReturnType<typeof learnerStorage>;
  api: ReturnType<typeof createCourseApi>;
  sitting: ReturnType<typeof createPaperRun>;
  /** A text or its way to the server has changed. */
  onText: (step: string, state: DraftState | null) => void;
  troubles: Troubles;
  /** Which sitting of this paper it is, from 1. */
  nth: number;
};

function Start({ extra, withReplies, onBegin, ...props }: PartProps & Pick<PaperProps, "extra" | "withReplies"> & { onBegin: () => void }) {
  const { skill, minutes, steps } = props.paper;
  const time = Math.round(withExtra(minutes * 60, extra) / 60);
  const alone = steps.some((step) => step.type === "speak" && step.task === 2 && !step.questions && !step.replies);
  const replies = steps.some((step) => step.type === "speak" && step.replies);
  return (
    <>
      <h2 tabIndex={-1} className="text-2xl sm:text-3xl">
        {skill === "speaking" ? `About ${minutesText(time)}, with a clock for each task` : `${minutesText(time)}, against the clock`}
      </h2>
      <ul className="grid list-disc gap-2 pl-5 text-lg">
        {HOW[skill].map((line) => (
          <li key={line}>{line}</li>
        ))}
        {replies && <li>The examiner follows a script. In task 2, press a button after each question to get a short reply. It can’t hear you, so a reply may not fit.</li>}
        {alone && (
          <li>
            In task 2 you find the questions yourself, as in the exam, so nobody here can know what to reply: pause after each one and imagine the answer.
            {withReplies && (
              <>
                {" "}
                To practise with an examiner who replies, do{" "}
                <Link href={`/learn/${withReplies.lesson}`} prefetch={false} className="font-bold text-spruce underline underline-offset-4">
                  module {withReplies.number}
                </Link>
                .
              </>
            )}
          </li>
        )}
        {skill !== "speaking" && <li>The clock doesn’t stop when you close the page. You can come back on this device until the time is up.</li>}
        <li>{skill === "listening" || skill === "reading" ? "You see what was right only at the end, with an explanation for every question." : "Choose a quiet time: it is best done in one sitting."}</li>
      </ul>
      {NO_VOICE[skill] && <VoiceCheck always without={NO_VOICE[skill]} />}
      <p className="note">{INVENTED}</p>
      <p>{skill === "listening" || skill === "reading" ? RANGE_COMES : NO_LEVEL}</p>
      <ExtraTimeNote extra={extra} />
      {skill === "writing" && steps.map((step) => step.type === "write" && <OldTexts key={step.id} {...props} step={step} />)}
      <MainAction>
        <button type="button" onClick={onBegin} className="btn max-sm:w-full sm:min-w-40">
          Start the paper
        </button>
      </MainAction>
    </>
  );
}
