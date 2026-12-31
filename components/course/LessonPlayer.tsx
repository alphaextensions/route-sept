"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { withFrench } from "@/components/French";
import { learnerStorage } from "@/components/test-runner/learner-storage";
import { PlaceContext } from "@/components/test-runner/place";
import { isMarked, type LessonFile, type Step } from "@/content/course/steps";
import type { Draft } from "@/lib/checks/types";
import type { Progress } from "@/lib/course/progress";
import { createCourseApi, type CourseApi } from "./api";
import { createLessonSession, type LessonSession, type LessonState } from "./lesson-session";
import { LessonEnd } from "./LessonEnd";
import { ReportProblem } from "./ReportProblem";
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
  lesson,
  moduleTitle,
  covers,
  next,
  saved,
  texts,
}: {
  userId: string;
  lesson: LessonForPlayer;
  moduleTitle: string;
  /** The lessons that a checkpoint asks about, in order. */
  covers: LessonLink[];
  next: NextLesson | null;
  /** What the server has. */
  saved: Progress | null;
  /** The learner's saved texts, by writing step. */
  texts: Record<string, Draft>;
}) {
  const { id, steps } = lesson;
  const [api] = useState(() => createCourseApi(userId, id));
  const [storage] = useState(() => learnerStorage(userId));
  const [session] = useState(() =>
    createLessonSession({
      lessonId: id, steps: steps.length, markedIds: steps.filter(isMarked).map((step) => step.id), saved, storage, api: api.session,
    }),
  );
  const [atFirst] = useState(session.getState);
  const state = useSyncExternalStore(session.subscribe, session.getState, () => atFirst);
  const screen = useRef<HTMLDivElement>(null);
  const { started, position, run, notice, unsaved } = state;

  useEffect(() => {
    session.start();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") speaker.stop();
      else session.refresh();
    };
    addEventListener("storage", session.refresh);
    addEventListener("pagehide", speaker.stop);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      removeEventListener("storage", session.refresh);
      removeEventListener("pagehide", speaker.stop);
      document.removeEventListener("visibilitychange", onVisibility);
      session.stop();
    };
  }, [session]);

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
    return () => speaker.stop();
  }, [started, run, position]);

  const step = position < steps.length ? steps[position] : null;
  return (
    <PlaceContext value={{ home: `/learn/${id}`, stillRunning: "", lastButton: "", done: "", ready: { text: "", link: "" }, after: () => "/learn" }}>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 pt-3 pb-10">
        <header className="grid gap-2">
          <div className="flex items-center justify-between gap-4">
            <Link href="/learn" prefetch={false} className="link">
              The course
            </Link>
            {/* Nothing to save yet when the lesson has only just been opened. */}
            {(unsaved || state.step > 0 || Object.keys(state.answers).length > 0) && <SaveState unsaved={unsaved} notice={notice} />}
          </div>
          <div>
            <p className="text-sm text-muted">{moduleTitle}</p>
            <h1 className="text-xl sm:text-2xl">{withFrench(lesson.title)}</h1>
          </div>
          {step && (
            <>
              {position === 0 && (
                <p className="text-muted">
                  {withFrench(lesson.goal)} About {lesson.minutes} minutes: stop at any step and carry on later.
                </p>
              )}
              <p className="mt-1 text-sm font-bold">
                Step {position + 1} of {steps.length}
              </p>
              <div className="flex gap-1" aria-hidden="true">
                {steps.map((other, i) => (
                  <span
                    key={other.id}
                    className={`h-1.5 flex-1 rounded-full ${i === position ? "bg-text" : i < Math.max(position, state.step) ? "bg-spruce" : "bg-line"}`}
                  />
                ))}
              </div>
            </>
          )}
        </header>

        <div role="status" className="empty:hidden">
          {state.startedElsewhere && (
            <p className="note">You started this lesson again on another device, so this page now shows that new run.</p>
          )}
          {step && notice && <SaveNotice notice={notice} work="Your answers are" />}
        </div>

        <div ref={screen} inert={!started} className="flex flex-col gap-6">
          {step ? (
            <>
              <div key={`${run} ${step.id} ${started}`} className="flex flex-col gap-5">
                <StepScreen step={step} lessonId={id} state={state} session={session} storage={storage} texts={texts} work={api.work} />
              </div>
              <div className="mt-4 grid gap-1 border-t-2 border-line pt-3">
                <div className="flex flex-wrap items-center justify-between gap-x-6">
                  {position > 0 && (
                    <button type="button" onClick={() => session.goTo(position - 1)} className="link cursor-pointer">
                      Previous step
                    </button>
                  )}
                  {position < state.step && (
                    <button type="button" onClick={() => session.goTo(state.done ? steps.length : state.step)} className="link cursor-pointer">
                      {state.done ? "Back to the result" : "Back to where I was"}
                    </button>
                  )}
                </div>
                <ReportProblem key={step.id} onReport={(note) => api.report(step.id, note)} />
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

function SaveState({ unsaved, notice }: { unsaved: boolean; notice: LessonState["notice"] }) {
  return <p className="text-sm text-muted">{!unsaved ? "Saved" : notice ? "Not saved yet" : "Saving…"}</p>;
}

function StepScreen({
  step,
  lessonId,
  state,
  session,
  storage,
  texts,
  work,
}: {
  step: Step;
  lessonId: string;
  state: LessonState;
  session: LessonSession;
  storage: ReturnType<typeof learnerStorage>;
  texts: Record<string, Draft>;
  work: CourseApi["work"];
}) {
  // An answer given before this step was opened, not the one that is being given.
  const [answered] = useState(step.id in state.answers);
  const onNext = session.next;
  const marked = {
    answered,
    seed: `${lessonId} ${step.id} ${state.run}`,
    onAnswer: (right: boolean) => session.answer(step.id, right),
    onNext,
  };
  switch (step.type) {
    case "explain":
    case "tip":
      return <Teach step={step} onNext={onNext} />;
    case "choice":
      return <Choice step={step} {...marked} />;
    case "gap":
      return <Gap step={step} {...marked} />;
    case "order":
      return <Order step={step} {...marked} />;
    case "match":
      return <Match step={step} {...marked} />;
    case "dictation":
      return <Dictation step={step} {...marked} />;
    case "listen":
      return <Listen step={step} {...marked} />;
    case "read":
      return <Read step={step} {...marked} />;
    case "write":
      return <Write step={step} lessonId={lessonId} saved={texts[step.id] ?? noText} storage={storage} api={work} onNext={onNext} />;
    case "speak":
      return <Speak step={step} onNext={onNext} />;
  }
}
const noText: Draft = { text: "", rev: 0, writer: null };
