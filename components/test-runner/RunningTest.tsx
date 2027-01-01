"use client";

import { useRouter } from "next/navigation";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { CardPage } from "@/components/CardPage";
import type { AttemptView } from "@/lib/attempts/types";
import { ApiError, type AttemptApi } from "./api";
import { createAttemptSession } from "./attempt-session";
import { Clock } from "./Clock";
import { FinishScreen } from "./FinishScreen";
import { LeaveDialog } from "./LeaveDialog";
import type { KeyValue } from "./learner-storage";
import { Notice, noticeText } from "./Notice";
import { PlaceContext } from "./place";
import { QuestionScreen } from "./QuestionScreen";
import { createRecordings } from "./recordings";
import { createServerClock, type ServerTime } from "./server-clock";

/** Remembers, for this tab, that the test was on screen: a reload then goes straight back to it. */
const OPEN_KEY = "open";

export function RunningTest({
  view,
  time,
  api,
  justStarted,
  storage,
  tabStorage,
}: {
  view: AttemptView;
  /** The server's time when it sent `view`. */
  time: ServerTime;
  api: AttemptApi;
  justStarted: boolean;
  storage: KeyValue;
  tabStorage: KeyValue;
}) {
  const router = useRouter();
  const place = useContext(PlaceContext);
  const [{ clock, session }] = useState(() => {
    const clock = createServerClock(time, async () => {
      try {
        return (await api.load(view.id)).time;
      } catch (error) {
        if (error instanceof ApiError && error.reason === "finished") session.close();
        throw error;
      }
    });
    const session = createAttemptSession({ view, storage, api, now: clock.now });
    return { clock, session };
  });
  const [recordings] = useState(() => createRecordings(view.paper === "L" ? view.questions.slice(session.getState().index) : []));
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const [open, setOpen] = useState(() => justStarted || tabStorage.getItem(OPEN_KEY) === view.id);
  const [leaving, setLeaving] = useState(false);
  const [warning, setWarning] = useState("");

  const { finishing, finished, notice, index } = state;
  const question = view.questions[index];
  const playing = state.heard[question.id] === "playing";
  const over = !!finishing || finished;
  const testing = open && !over;
  const { visitor } = place;
  const timeUp = finishing === "time";
  const result = place.after(view.id, timeUp);

  useEffect(() => {
    session.start();
    return session.stop;
  }, [session]);
  useEffect(() => {
    if (over) return;
    clock.start();
    return clock.stop;
  }, [clock, over]);
  useEffect(() => {
    if (!testing) return;
    recordings.start();
    return recordings.stop;
  }, [recordings, testing]);

  useEffect(() => {
    if (!finished) return;
    tabStorage.removeItem(OPEN_KEY);
    if (visitor) visitor.onFinished(timeUp);
    else router.replace(result);
  }, [finished, result, router, tabStorage, timeUp, visitor]);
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
  // Closing or reloading the page loses nothing, except the rest of a recording. A visitor loses the test.
  useEffect(() => {
    if (!playing && !(visitor && !over)) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [over, playing, visitor]);

  function leave() {
    session.recordingEnded();
    tabStorage.removeItem(OPEN_KEY);
    setLeaving(false);
    setOpen(false);
  }

  if (over) {
    return (
      <main data-in-test className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 py-10">
        <FinishScreen state={state} result={result} onRetry={session.retryFinish} />
      </main>
    );
  }

  const countdown = (
    <Clock key={String(open)} deadline={Date.parse(view.deadlineAt)} now={clock.now} onWarning={setWarning} onEnd={() => session.finish("time")} />
  );
  if (!open) {
    return (
      <CardPage>
        <h1>{place.stillRunning}</h1>
        <div className="flex items-center justify-between gap-4">
          <p>
            Question {index + 1} of {view.questions.length}
          </p>
          {countdown}
        </div>
        <p className="text-muted">The clock doesn’t stop while you are away. Your answers so far are kept{visitor && " as long as this page stays open"}.</p>
        <Notice notice={notice} />
        <button
          type="button"
          onClick={() => {
            session.refresh();
            setOpen(true);
          }}
          className="btn"
        >
          Resume the test
        </button>
      </CardPage>
    );
  }
  return (
    <main data-in-test className="flex w-full flex-1 flex-col">
      <div className="sticky top-0 z-10 border-b border-line bg-background">
        <div className="mx-auto flex min-h-16 w-full max-w-2xl items-center justify-between px-5">
          <button type="button" onClick={() => setLeaving(true)} className="link cursor-pointer">
            Leave
          </button>
          {countdown}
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
      {leaving && <LeaveDialog recording={playing} onStay={() => setLeaving(false)} onLeave={leave} />}
    </main>
  );
}
