"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { AttemptView } from "@/lib/attempts/types";
import { attemptApi } from "./api";
import { createAttemptSession } from "./attempt-session";
import { Clock } from "./Clock";
import { FinishScreen } from "./FinishScreen";
import { LeaveDialog } from "./LeaveDialog";
import type { KeyValue } from "./learner-storage";
import { Notice, noticeText } from "./Notice";
import { QuestionScreen } from "./QuestionScreen";
import { createRecordings } from "./recordings";

/** Remembers, for this tab, that the test was on screen: a reload then goes straight back to it. */
const OPEN_KEY = "open";

/** `offset` is the server's clock minus this device's, in milliseconds. */
export function RunningTest({
  view,
  offset,
  justStarted,
  storage,
  tabStorage,
}: {
  view: AttemptView;
  offset: number;
  justStarted: boolean;
  storage: KeyValue;
  tabStorage: KeyValue;
}) {
  const router = useRouter();
  const now = useCallback(() => Date.now() + offset, [offset]);
  const [session] = useState(() => createAttemptSession({ view, storage, api: attemptApi, now }));
  const [recordings] = useState(() => createRecordings(view.questions.slice(session.getState().index)));
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const [open, setOpen] = useState(() => justStarted || tabStorage.getItem(OPEN_KEY) === view.id);
  const [leaving, setLeaving] = useState(false);
  const [warning, setWarning] = useState("");

  const { finishing, finished, notice, index } = state;
  const question = view.questions[index];
  const playing = state.heard[question.id] === "playing";
  const testing = open && !finishing && !finished;

  useEffect(() => {
    session.start();
    return session.stop;
  }, [session]);
  useEffect(() => {
    if (!testing) return;
    recordings.start();
    return recordings.stop;
  }, [recordings, testing]);

  useEffect(() => {
    if (!finished) return;
    tabStorage.removeItem(OPEN_KEY);
    router.replace(`/results/${view.id}${finishing === "time" ? "?time=up" : ""}`);
  }, [finished, finishing, router, tabStorage, view.id]);
  useEffect(() => {
    if (testing) tabStorage.setItem(OPEN_KEY, view.id);
  }, [testing, tabStorage, view.id]);

  // The browser's back button, or a swipe, asks before leaving too: it only removes this extra entry.
  useEffect(() => {
    if (!testing) return;
    const stay = () => history.pushState(null, "", location.href);
    const onBack = () => {
      stay();
      setLeaving(true);
    };
    stay();
    addEventListener("popstate", onBack);
    return () => removeEventListener("popstate", onBack);
  }, [testing]);
  // Closing or reloading the page loses nothing, except the rest of a recording.
  useEffect(() => {
    if (!playing) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [playing]);

  function leave() {
    session.recordingEnded();
    tabStorage.removeItem(OPEN_KEY);
    setLeaving(false);
    setOpen(false);
  }

  if (finishing || finished) {
    return (
      <main data-in-test className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 py-10">
        <FinishScreen state={state} />
      </main>
    );
  }

  const clock = (
    <Clock key={String(open)} deadline={Date.parse(view.deadlineAt)} now={now} onWarning={setWarning} onEnd={() => session.finish("time")} />
  );
  if (!open) {
    return (
      <main className="card-page">
        <h1>Your listening test is still running</h1>
        <div className="flex items-center justify-between gap-4">
          <p>
            Question {index + 1} of {view.questions.length}
          </p>
          {clock}
        </div>
        <p className="text-muted">The clock doesn’t stop while you are away. Your answers so far are kept.</p>
        <Notice notice={notice} />
        <button type="button" onClick={() => setOpen(true)} className="btn">
          Resume the test
        </button>
      </main>
    );
  }
  return (
    <main data-in-test className="flex w-full flex-1 flex-col">
      <div className="sticky top-0 z-10 border-b border-line bg-background">
        <div className="mx-auto flex min-h-16 w-full max-w-2xl items-center justify-between px-5">
          <button type="button" onClick={() => setLeaving(true)} className="link cursor-pointer">
            Leave
          </button>
          {clock}
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-5 py-6">
        <QuestionScreen
          key={question.id}
          view={view}
          state={state}
          session={session}
          address={() => recordings.addressOf(question)}
        />
        {/* Below the question, so that the options never move under a finger. */}
        <Notice notice={notice} />
      </div>
      {/* Read out by screen readers, but never over a recording. */}
      <p role="status" className="sr-only">
        {playing ? "" : [warning, noticeText(notice)].filter(Boolean).join(" ")}
      </p>
      {leaving && <LeaveDialog onStay={() => setLeaving(false)} onLeave={leave} />}
    </main>
  );
}
