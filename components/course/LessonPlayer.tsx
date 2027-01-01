"use client";

import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { withFrench } from "@/components/French";
import { isUnsent } from "@/components/check/draft";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { PlaceContext } from "@/components/test-runner/place";
import { isMarked, isTask, type LessonFile, type Step } from "@/content/course/steps";
import type { Draft } from "@/lib/checks/types";
import type { Progress } from "@/lib/course/progress";
import type { ExtraTime } from "@/lib/exam/extra-time";
import { minutesText } from "@/lib/course/time";
import { versionIds } from "@/lib/course/versions";
import { createCourseApi, type CourseApi } from "./api";
import { createLessonSession, type LessonSession, type LessonState } from "./lesson-session";
import { LessonEnd } from "./LessonEnd";
import { emptyOutbox, isLost, workKey } from "./outbox";
import { ReportProblem } from "./ReportProblem";
import { saveText } from "./save-text";
import { SaveNotice } from "./SaveNotice";
import { speaker } from "./speak-text";
import { Choice } from "./steps/Choice";
import { Dictation } from "./steps/Dictation";
import { Gap } from "./steps/Gap";
import { Listen } from "./steps/Listen";
import { Match } from "./steps/Match";
import { Order } from "./steps/Order";
import { Read } from "./steps/Read";
import { Speak } from "./steps/Speak";
import { Teach } from "./steps/Teach";
import { Write } from "./steps/Write";
import { createCourseOutbox, UnsentNotice } from "./UnsentWork";
import { usesVoice, VoiceCheck } from "./VoiceCheck";

export type LessonForPlayer = {
  id: string;
  kind: "lesson" | "checkpoint";
  title: string;
  goal: string;
  minutes: number | null;
  steps: Step[];
  phrases: LessonFile["phrases"];
};
export type LessonLink = { id: string; title: string };
export type NextLesson = LessonLink & { kind: "lesson" | "checkpoint"; locked: boolean };

/** One lesson, one step at a time. The state lives in the session; this shows it and moves the focus. */
export function LessonPlayer({
  userId,
  seed,
  lesson,
  moduleTitle,
  covers,
  next,
  saved,
  texts,
  extra,
}: {
  userId: string;
  /** This learner's own, so that options stand in another order for someone else. */
  seed: string;
  lesson: LessonForPlayer;
  moduleTitle: string;
  /** The lessons that a checkpoint asks about, in order. */
  covers: LessonLink[];
  next: NextLesson | null;
  /** What the server has. */
  saved: Progress | null;
  /** The learner's saved texts, by writing step. */
  texts: Record<string, Draft>;
  /** For the tasks that have a time. */
  extra: ExtraTime;
}) {
  const { id, steps } = lesson;
  const [api] = useState(() => createCourseApi(userId, id));
  const [storage] = useState(() => learnerStorage(userId));
  const [session] = useState(() =>
    createLessonSession({
      lessonId: id, steps: steps.length, markedIds: steps.filter(isMarked).map((step) => step.id),
      taskIds: steps.filter(isTask).map((step) => step.id), saved, storage, api: api.session,
    }),
  );
  const [atFirst] = useState(session.getState);
  const state = useSyncExternalStore(session.subscribe, session.getState, () => atFirst);
  const [outbox] = useState(() => createCourseOutbox(userId));
  const left = useSyncExternalStore(outbox.subscribe, outbox.getState, () => emptyOutbox);
  /** The text on the screen can't be sent for now. */
  const [stuck, setStuck] = useState(false);
  /** Reports that are written and not sent, by step. */
  const [notes, setNotes] = useState<Record<string, string>>({});
  const screen = useRef<HTMLDivElement>(null);
  const { started, position, run, notice, unsaved } = state;

  const openStep = useCallback(() => ({ lesson: id, step: steps[session.getState().position]?.id ?? null }), [id, steps, session]);
  useEffect(() => {
    /** A link to one step of this lesson: one that the learner has been at, or has a text for, from before they started it again. */
    const followLink = () => {
      const at = steps.findIndex((step) => `#${step.id}` === location.hash);
      if (at < 0) return;
      history.replaceState(history.state, "", location.pathname);
      if (at <= session.getState().step || versionIds(steps[at].id).some((version) => isUnsent(storage, workKey(id, version)))) session.goTo(at);
    };
    session.start();
    followLink();
    outbox.start(openStep());
    const onVisibility = () => {
      if (document.visibilityState === "hidden") speaker.stop();
      else session.refresh();
    };
    const onStorage = () => {
      session.refresh();
      outbox.look();
    };
    addEventListener("storage", onStorage);
    addEventListener("hashchange", followLink);
    addEventListener("pagehide", speaker.stop);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      removeEventListener("storage", onStorage);
      removeEventListener("hashchange", followLink);
      removeEventListener("pagehide", speaker.stop);
      document.removeEventListener("visibilitychange", onVisibility);
      session.stop();
      outbox.stop();
    };
  }, [session, outbox, openStep, steps, id, storage]);

  // A new step starts at its top, in silence. Not when the page opens, where nothing has moved yet.
  const shown = useRef<string>(null);
  const onStep = useEffectEvent((step: string) => {
    if (shown.current !== null && shown.current !== step) {
      scrollTo(0, 0);
      screen.current!.querySelector<HTMLElement>("h2")!.focus({ preventScroll: true });
    }
    shown.current = step;
  });
  useEffect(() => {
    if (!started) return;
    onStep(`${run} ${position}`);
    // A text that was just left may not have reached the server.
    outbox.look(openStep());
    return () => speaker.stop();
  }, [started, run, position, outbox, openStep]);

  const step = position < steps.length ? steps[position] : null;
  const unsent = unsaved || left.unsent;
  /** Here for a text of an earlier run, at a step that this run hasn't reached. The only way from here is back. */
  const ahead = position > state.step;
  return (
    <PlaceContext value={{ home: `/learn/${id}`, stillRunning: "", lastButton: "", done: "", ready: { text: "", link: "" }, after: () => "/learn" }}>
      <main className="lesson mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 pt-3 pb-10">
        <header className="grid gap-2">
          <div className="flex items-center justify-between gap-4">
            <Link href="/learn" prefetch={false} className="link">
              The course
            </Link>
            {/* Not before the device has been read. And there is nothing to save yet when the lesson has only just been opened. */}
            {started && (unsent || state.step > 0 || Object.keys(state.answers).length > 0) && (
              <p className="text-sm text-muted">
                {saveText(unsent, stuck || !!notice || left.items.some((item) => !isLost(item) && (item.notice || item.conflict)))}
              </p>
            )}
          </div>
          <div>
            <p className="text-sm text-muted">{withFrench(moduleTitle)}</p>
            <h1 className="text-xl sm:text-2xl">{withFrench(lesson.title)}</h1>
          </div>
          {step && (
            <>
              {position === 0 && (
                <p className="text-muted">
                  {withFrench(lesson.goal)} About {minutesText(lesson.minutes!)}: stop at any step and carry on later.
                </p>
              )}
              <p className="mt-1 text-sm font-bold">
                Step {position + 1} of {steps.length}
              </p>
              <div className="flex gap-1" aria-hidden="true">
                {steps.map((other, i) => (
                  <span
                    key={other.id}
                    className={`h-1.5 flex-1 rounded-full ${i === position ? "bg-text" : i < state.step ? "bg-spruce" : "bg-line"}`}
                  />
                ))}
              </div>
            </>
          )}
        </header>

        {/* Not the same reason twice. */}
        <UnsentNotice outbox={outbox} items={left.items} hide={!!notice}>
          {state.startedElsewhere && (
            <p className="note">You started this lesson again on another device, so this page now shows that new run.</p>
          )}
          {step && notice && <SaveNotice notice={notice} work="Your answers are" />}
        </UnsentNotice>

        {started && step && position === 0 && usesVoice(steps) && (
          <VoiceCheck without="Parts of this lesson are read aloud. Without a voice you get their text to read instead, so you don’t practise listening." />
        )}
        <div ref={screen} inert={!started} className="flex flex-col gap-6">
          {step ? (
            <>
              <div key={`${run} ${step.id} ${started}`} className="flex flex-col gap-5">
                <StepScreen
                  step={step}
                  lessonId={id}
                  seed={seed}
                  state={state}
                  session={session}
                  storage={storage}
                  texts={texts}
                  extra={extra}
                  work={api.work}
                  backTo={ahead ? state.step + 1 : null}
                  onDraft={(stuck) => {
                    setStuck(stuck);
                    outbox.look();
                  }}
                />
              </div>
              <div className="mt-4 grid gap-1 border-t-2 border-line pt-3">
                <div className="flex flex-wrap items-center justify-between gap-x-6">
                  {position > 0 && !ahead && (
                    <button type="button" onClick={() => session.goTo(position - 1)} className="link cursor-pointer">
                      Previous step
                    </button>
                  )}
                  {position !== state.step && (
                    <button type="button" onClick={() => session.goTo(state.done ? steps.length : state.step)} className="link cursor-pointer">
                      {state.done ? "Back to the result" : "Back to where I was"}
                    </button>
                  )}
                </div>
                <ReportProblem key={step.id} first={notes[step.id]} onNote={(note) => setNotes((all) => ({ ...all, [step.id]: note }))} onReport={(note) => api.report(step.id, note)} />
              </div>
            </>
          ) : (
            <LessonEnd lesson={lesson} covers={covers} next={next} state={state} onGoTo={session.goTo} onRestart={() => void session.restart()} />
          )}
        </div>
      </main>
    </PlaceContext>
  );
}

function StepScreen({
  step,
  lessonId,
  seed,
  state,
  session,
  storage,
  texts,
  extra,
  work,
  backTo,
  onDraft,
}: {
  step: Step;
  lessonId: string;
  seed: string;
  state: LessonState;
  session: LessonSession;
  storage: ReturnType<typeof learnerStorage>;
  texts: Record<string, Draft>;
  extra: ExtraTime;
  work: CourseApi["work"];
  backTo: number | null;
  onDraft: (stuck: boolean) => void;
}) {
  // An answer given before this step was opened, not the one that is being given.
  const [answered] = useState(step.id in state.answers);
  const onNext = session.next;
  const marked = {
    answered,
    seed: `${seed} ${lessonId} ${step.id} ${state.run}`,
    onAnswer: (right: boolean) => session.answer(step.id, right),
    onNext,
  };
  /** Leaves a writing or speaking task. */
  const leave = (did: boolean) => {
    session.task(step.id, did);
    onNext();
  };
  const typed = { ...marked, slipped: state.slips.includes(step.id), onSlip: () => session.slip(step.id) };
  switch (step.type) {
    case "explain":
    case "tip":
      return <Teach step={step} onNext={onNext} />;
    case "choice":
      return <Choice step={step} {...marked} />;
    case "gap":
      return <Gap step={step} {...typed} />;
    case "order":
      return <Order step={step} {...marked} />;
    case "match":
      return <Match step={step} {...marked} />;
    case "dictation":
      return <Dictation step={step} {...typed} />;
    case "listen":
      return <Listen step={step} {...marked} />;
    case "read":
      return <Read step={step} {...marked} />;
    case "write":
      return <Write step={step} lessonId={lessonId} texts={texts} storage={storage} api={work} backTo={backTo} onDraft={onDraft} onNext={leave} onSkip={() => leave(false)} />;
    case "speak":
      return <Speak step={step} extra={extra} onNext={() => leave(true)} onSkip={() => leave(false)} />;
  }
}
