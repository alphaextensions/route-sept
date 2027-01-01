"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { CardPage } from "@/components/CardPage";
import { ExtraTimeNote } from "@/components/ExtraTimeNote";
import type { AttemptView } from "@/lib/attempts/types";
import type { ExtraTime } from "@/lib/exam/extra-time";
import { ApiError, createAttemptApi, type AttemptApi } from "./api";
import { hasWork, type Notice as Reason } from "./attempt-session";
import { learnerStorage, type KeyValue } from "./learner-storage";
import { Notice, noticeText, SignInAgain } from "./Notice";
import { createRetrier } from "./retrier";
import { RunningTest } from "./RunningTest";
import type { ServerTime } from "./server-clock";

export type Phase =
  /** Asking the server about the attempt. */
  | { name: "checking"; notice: Reason | null }
  | { name: "ready"; busy: boolean; notice: Reason | null }
  | { name: "running"; view: AttemptView; time: ServerTime; justStarted: boolean };

export const reasonOf = (error: unknown) => (error instanceof ApiError ? error.reason : "unreachable");
const checkMessages: Partial<Record<Reason, string>> = {
  unreachable: "We couldn’t reach your test. We’ll keep trying; any answers you gave are safe on this device.",
};
const startMessages: Partial<Record<Reason, string>> = {
  "too-many": noticeText("too-many"),
  unreachable: "We couldn’t start the test. Check your connection, then press the button again.",
  "signed-out": "You are signed out. Sign in again to start the test.",
};

/**
 * The way into a test: finds out whether it is running, and starts it. Every page with a test uses this one,
 * and decides itself which attempt it is about and what to do when that one is over or unknown.
 */
export function useEntry(
  userId: string,
  {
    find,
    onFinished,
    onMissing,
  }: {
    /** The attempt to ask the server about, or null when there is none. Keep it the same between renders. */
    find: (storage: KeyValue) => string | null;
    onFinished: (id: string, storage: KeyValue) => void;
    /** The server has no such attempt. A start is offered in any case. */
    onMissing?: (id: string, storage: KeyValue) => void;
  },
) {
  const [api] = useState(() => createAttemptApi(userId));
  const [storage] = useState(() => learnerStorage(userId));
  const [tabStorage] = useState(() => learnerStorage(userId, () => sessionStorage));
  const [phase, setPhase] = useState<Phase>({ name: "checking", notice: null });
  const finished = useEffectEvent((id: string) => onFinished(id, storage));
  const missing = useEffectEvent((id: string) => onMissing?.(id, storage));

  useEffect(() => {
    const check = createRetrier(async () => {
      const id = find(storage);
      if (!id) {
        setPhase({ name: "ready", busy: false, notice: null });
        return true;
      }
      try {
        const { attempt, time } = await api.load(id);
        setPhase({ name: "running", view: attempt, time, justStarted: false });
        return true;
      } catch (error) {
        const reason = reasonOf(error);
        if (reason === "finished") {
          // This device never heard back.
          finished(id);
        } else if (reason === "other-account") {
          onOtherAccount(storage, id, setPhase);
        } else if (reason === "missing") {
          missing(id);
          setPhase({ name: "ready", busy: false, notice: null });
        } else {
          setPhase({ name: "checking", notice: reason });
          return reason === "rejected";
        }
        return true;
      }
    });
    check.start();
    check.run();
    return check.stop;
  }, [api, find, storage]);

  /** Starts the attempt, or says why not. Returns the two reasons that are for the page to deal with. */
  async function start(id: string, test?: Parameters<typeof api.start>[1]): Promise<"finished" | "missing" | null> {
    setPhase({ name: "ready", busy: true, notice: null });
    try {
      const { attempt, time } = await api.start(id, test);
      setPhase({ name: "running", view: attempt, time, justStarted: true });
    } catch (error) {
      const reason = reasonOf(error);
      if (reason === "finished" || reason === "missing") return reason;
      if (reason === "other-account") onOtherAccount(storage, id, setPhase);
      else fail(reason);
    }
    return null;
  }
  const fail = (notice: Reason) => setPhase({ name: "ready", busy: false, notice });

  return { api, storage, tabStorage, phase, start, fail };
}

/**
 * Someone else has signed in since this page was made, so nothing may be stored or sent under its learner.
 * What that learner did here is never removed, only pointed out. With nothing to lose, the page is loaded
 * again, and the server says who is signed in.
 */
function onOtherAccount(storage: KeyValue, id: string, setPhase: (phase: Phase) => void) {
  if (hasWork(storage, id)) return setPhase({ name: "checking", notice: "other-account" });
  location.reload();
}

/** The test once it runs; before that, what to expect and the button that starts the clock. */
export function EntryScreen({
  entry: { api, storage, tabStorage, phase },
  title,
  intro,
  questions,
  minutes,
  extra,
  rules,
  marker,
  button,
  onStart,
  above,
  children,
}: {
  entry: { api: AttemptApi; storage: KeyValue; tabStorage: KeyValue; phase: Phase };
  title: string;
  intro: string;
  questions: number;
  /** With the extra time. */
  minutes: number;
  extra: ExtraTime;
  rules: string[];
  /** The class that gives the list its skill's colour. */
  marker: string;
  button: string;
  onStart: () => void;
  /** Before everything else. */
  above?: ReactNode;
  /** Below the button. */
  children?: ReactNode;
}) {
  if (phase.name === "running") {
    const { view, time, justStarted } = phase;
    return (
      <RunningTest view={view} time={time} justStarted={justStarted} api={api} storage={storage} tabStorage={tabStorage} />
    );
  }
  if (phase.name === "checking" && phase.notice) {
    return (
      <CardPage>
        <h1>{title}</h1>
        <div role="alert">
          <Notice notice={phase.notice}>{checkMessages[phase.notice]}</Notice>
        </div>
      </CardPage>
    );
  }
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 py-10">
      <div className="panel flex flex-col gap-6 p-6 sm:p-10">
        {above}
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        <p className="text-lg">{intro}</p>
        <dl className="grid grid-cols-2 gap-3">
          {[
            [String(questions), "questions"],
            [`About ${minutes}`, "minutes"],
          ].map(([number, unit]) => (
            <div key={unit} className="flex flex-col-reverse rounded-2xl bg-soft px-4 py-3">
              <dt className="text-muted">{unit}</dt>
              <dd className="font-display text-2xl font-extrabold sm:text-3xl">{number}</dd>
            </div>
          ))}
        </dl>
        <ul className={`grid list-disc gap-2 pl-5 ${marker}`}>
          {rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        <ExtraTimeNote extra={extra} />
        {phase.notice && (
          <p role="alert" className="note">
            {startMessages[phase.notice] ?? "Something went wrong on our side. Please press the button again in a moment."}
          </p>
        )}
        {phase.name === "checking" ? (
          <p role="status" className="note">
            Checking for a running test…
          </p>
        ) : phase.notice === "signed-out" ? (
          <SignInAgain />
        ) : (
          <button type="button" onClick={onStart} disabled={phase.busy} className="btn disabled:opacity-100">
            {phase.busy ? "Starting…" : button}
          </button>
        )}
        {children}
      </div>
    </main>
  );
}
